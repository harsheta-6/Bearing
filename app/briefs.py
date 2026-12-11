"""One-page, in-memory record summaries with an explicit local/demo boundary."""

from collections import Counter
from html import escape
from io import BytesIO
from pathlib import Path
from typing import Literal
from uuid import UUID

from fastapi import APIRouter, HTTPException, Request, Response
from reportlab.lib.colors import HexColor, white
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.pdfgen.canvas import Canvas
from reportlab.platypus import Paragraph

from app.contracts import Event, User, UserContext
from app.cycles import derive_cycles, derive_starts
from app.intelligence.engine import checkpoint_history, evaluate, evaluate_demo
from app.intelligence.models import InferenceRun, Scenario
from app.profiles import age_at
from app.storage import get_contexts, get_events, get_gap_resolutions, get_user

router = APIRouter(prefix="/api", tags=["Record summaries"])
FONT_DIR = Path(__file__).with_name("assets") / "fonts"
for font_name, filename in (("BearingBody", "Figtree-Regular.ttf"), ("BearingBold", "Figtree-Bold.ttf"),
                            ("BearingHeading", "Fraunces-Semibold.ttf")):
    pdfmetrics.registerFont(TTFont(font_name, str(FONT_DIR / filename)))

INK = HexColor("#2E1A2F")
PEACH = HexColor("#FFE8D6")
FOG = HexColor("#F8D9C4")
MUTED = HexColor("#66485E")
QUESTIONS = [
    "What do these dates and symptoms help us understand?",
    "Which changes or effects on daily life should I describe in more detail?",
    "Could the context I have shared affect how we interpret this record?",
    "Are any examinations or tests appropriate, and what would each help clarify?",
    "What should I record next, and when should we review it together?",
]


def _response(content: bytes, synthetic=False) -> Response:
    filename = "bearing-invented-example.pdf" if synthetic else "bearing-record-summary.pdf"
    return Response(content, media_type="application/pdf", headers={
        "Content-Disposition": f'attachment; filename="{filename}"', "Cache-Control": "no-store",
        "X-Content-Type-Options": "nosniff",
    })


@router.get("/users/{user_id}/brief.pdf")
def local_brief(user_id: UUID, request: Request):
    state = request.app.state
    with state.store.transaction() as connection:
        user = get_user(connection, user_id)
        if user is None:
            raise HTTPException(404, "unknown profile")
        contexts, events = get_contexts(connection, user_id), get_events(connection, user_id)
        gaps = get_gap_resolutions(connection, user_id)
        run = evaluate(user, contexts, events, gaps, state.today(), state.intelligence)
    return _response(render_brief(user, contexts, events, gaps, run, state.ingestion.gap_threshold))


@router.get("/demo/brief.pdf")
def demo_brief(request: Request, scenario: Scenario = "hero",
               checkpoint: Literal["starting", "growing", "full"] = "full"):
    config = request.app.state.intelligence
    try:
        history, _ = checkpoint_history(scenario, config.quality, checkpoint)
    except ValueError as error:
        raise HTTPException(422, str(error)) from None
    run = evaluate_demo(scenario, config, checkpoint)
    return _response(render_brief(history.user, history.contexts, history.events, history.gaps,
                                  run, request.app.state.ingestion.gap_threshold), True)


def render_brief(user: User, contexts: list[UserContext], events: list[Event], gaps, run: InferenceRun,
                 gap_threshold: int) -> bytes:
    output = BytesIO()
    canvas = Canvas(output, pagesize=A4, pageCompression=1)
    width, height = A4
    left, right = 36, width - 36
    available = right - left
    as_of = run.snapshot.as_of_date
    events = [item for item in events if item.event_date <= as_of]
    cycles = derive_cycles(user.id, events, {item.interval for item in gaps}, gap_threshold)
    starts = derive_starts(events)
    canvas.setTitle("Bearing - invented example" if run.synthetic else "Bearing - local record summary")
    canvas.setAuthor("Bearing")
    canvas.setFillColor(PEACH)
    canvas.rect(0, 0, width, height, fill=1, stroke=0)

    def text(value, x, y, size=10, font="BearingBody", color=INK):
        canvas.setFillColor(color)
        canvas.setFont(font, size)
        canvas.drawString(x, y, str(value))

    def paragraph(value, x, top, span=available, size=10, font="BearingBody", color=INK):
        style = ParagraphStyle("brief", fontName=font, fontSize=size, leading=size * 1.3, textColor=color)
        item = Paragraph(escape(str(value)), style)
        _, block_height = item.wrap(span, height)
        item.drawOn(canvas, x, top - block_height)
        return top - block_height

    def heading(value, top, x=left):
        text(value, x, top, 14, "BearingHeading")
        return top - 18

    canvas.setFillColor(HexColor("#C2306B"))
    canvas.circle(left + 11, height - 43, 11, fill=1, stroke=0)
    canvas.setStrokeColor(white)
    canvas.setLineWidth(2)
    canvas.line(left + 11, height - 43, left + 17, height - 35)
    text("bearing", left + 30, height - 50, 24, "BearingHeading")
    text("Record for a healthcare conversation", left, height - 76, 14, "BearingHeading")
    label = "INVENTED EXAMPLE - pending clinical review" if run.synthetic else "LOCAL RECORD - no clinical assessment"
    text(label, left, height - 96, 9, "BearingBold")
    nickname = user.nickname
    supported = pdfmetrics.getFont("BearingBody").face.charWidths
    omitted_name = any(ord(char) not in supported for char in nickname)
    if omitted_name:
        nickname = "Local profile (nickname available in app)"
    bottom = paragraph(f"{nickname} | Age {age_at(user.dob, as_of)}", left, height - 110,
                       size=13, font="BearingBold")
    first = min((item.event_date for item in events), default=None)
    date_range = f"{first.isoformat()} to {as_of.isoformat()}" if first else f"No observations; as of {as_of.isoformat()}"
    text(date_range, left, bottom - 15, 9, color=MUTED)
    source_counts = Counter(item.source.value for item in events)
    recalled = sum(bool(item.date_uncertainty_days) for item in starts)
    quality = f"{len(events)} observations; {len(cycles)} completed intervals; {recalled} uncertain starts; {sum(not item.eligible for item in cycles)} gaps awaiting review."
    paragraph(quality, left, 663, size=10)
    source_line = "; ".join(f"{name.replace('_', ' ')}: {count}" for name, count in sorted(source_counts.items())) or "No source records yet."
    paragraph(source_line, left, 632, size=8.5, color=MUTED)
    pattern_y = heading("What the record shows", 602)
    eligible = [item.length_days for item in cycles if item.eligible]
    pattern = (f"Resolved intervals range from {min(eligible)} to {max(eligible)} days. " if eligible else "There are no resolved intervals to compare yet. ")
    pattern += (f"Invented {run.result.result_json.top_stage} example; {run.result.result_json.confidence} confidence, not a diagnosis."
                if run.synthetic and run.result.result_json.top_stage else
                "Stage estimates and clinical alerts were not assessed; this summary describes saved observations only.")
    paragraph(pattern, left, pattern_y, size=10)

    text("Cycle-length timeline | latest 8 completed intervals", left, 539, 10, "BearingBold")
    chart_x, chart_y, chart_w, chart_h = left + 28, 450, available - 40, 66
    shown = cycles[-8:]
    canvas.setStrokeColor(MUTED)
    canvas.setLineWidth(.7)
    canvas.line(chart_x, chart_y, chart_x + chart_w, chart_y)
    if shown:
        maximum = max(item.length_days for item in shown)
        for index, cycle in enumerate(shown):
            x = chart_x + (index + .5) * chart_w / len(shown)
            y = chart_y + cycle.length_days / max(maximum, 1) * chart_h
            canvas.setStrokeColor(INK if cycle.eligible else MUTED)
            canvas.setDash([] if cycle.eligible else [2, 2])
            canvas.line(x, chart_y, x, y)
            text(str(cycle.length_days), x - 6, y + 5, 8, "BearingBold")
            text(cycle.start_date.strftime("%d %b"), x - 13, chart_y - 13, 7)
        canvas.setDash([])
        text("Days; dashed = unresolved gap. Recall bounds remain uncertain.", left, 420, 8, color=MUTED)
    else:
        text("At least two starts are needed for an interval.", chart_x, chart_y + 25, 10, color=MUTED)

    column_width = available / 2 - 12
    y = heading("Observed symptoms | last 28 days", 394)
    symptom_days = {}
    for event in events:
        if event.type == "symptom" and 0 <= (as_of - event.event_date).days < 28:
            symptom_days.setdefault(event.payload_json["name"], set()).add(event.event_date)
    ordered = sorted(symptom_days, key=lambda key: (-len(symptom_days[key]), key))
    for name in ordered[:5]:
        count = len(symptom_days[name])
        label = name.replace('_', ' ').capitalize()
        if len(label) > 30:
            label = label[:27] + "..."
        paragraph(f"{label}: {count} logged {'day' if count == 1 else 'days'}", left, y, column_width, 9)
        y -= 16
    if not ordered:
        paragraph("No symptom observations in this window.", left, y, column_width, 9)
    text("Unlogged days are unknown.", left, 279, 8, color=MUTED)
    x_context = left + available / 2 + 12
    y_context = heading("Declared context", 394, x_context)
    active = {item.kind: item.value_json for item in contexts
              if item.valid_from <= as_of and (item.valid_to is None or as_of <= item.valid_to)}
    selected_context = [(kind, active[kind]) for kind in ("period_status", "pregnancy_status", "medication", "condition", "surgical_history") if kind in active]
    for kind, value in selected_context:
        content = ", ".join(value) if isinstance(value, list) else str(value)
        y_context = paragraph(f"{kind.replace('_', ' ')}: {content.replace('_', ' ') or 'nothing shared'}",
                              x_context, y_context, column_width, 8.5) - 4

    y = heading("Five questions to bring", 255)
    for index, question in enumerate(QUESTIONS, 1):
        y = paragraph(f"{index}. {question}", left, y, size=9) - 4
    y = heading("Limits and next conversation", 132)
    limitations = "Not a medical device. No diagnosis, medication advice or clinical clearance. This is a summary, not a test recommendation. Data can be incomplete; unresolved gaps and recalled dates need discussion. "
    if run.synthetic:
        limitations += "All people and observations are invented. Rules, model and recommendation content are pending qualified review. "
    else:
        limitations += "Ordinary-profile stage estimates, plans and clinical alerts remain disabled pending qualified review. "
    if age_at(user.dob, as_of) < 18:
        limitations += "If you feel comfortable, bring a trusted adult to the conversation. "
    if len(ordered) > 5:
        limitations += f"{len(ordered)-5} other symptom labels are available in the app. "
    if omitted_name:
        limitations += "Nickname omitted because its characters are unavailable in the bundled print font. "
    paragraph(limitations, left, y, size=8)
    basis = "Fixed invented record" if run.synthetic else "Current active local records"
    text(f"Record through {as_of.isoformat()} | {basis} | 1 / 1", left, 25, 7.5, color=MUTED)
    canvas.showPage()
    canvas.save()
    return output.getvalue()
