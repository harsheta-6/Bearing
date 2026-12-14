"""Consent, exact age, declared scope and capture context."""

from datetime import UTC, date, datetime
from uuid import uuid4

from app.contracts import User, UserContext
from app.ingestion.models import OnboardingRequest, Profile


def age_at(dob: date, today: date) -> int:
    if dob > today:
        raise ValueError("birth date must not be in the future")
    return today.year - dob.year - ((today.month, today.day) < (dob.month, dob.day))


def scope_reasons(age: int, declarations: dict) -> list[str]:
    reasons = []
    if age < 13:
        reasons.append("under_13")
    pregnancy = declarations.get("pregnancy_status")
    if pregnancy in {"pregnant", "breastfeeding", "postpartum"}:
        reasons.append(pregnancy)
    period = declarations.get("period_status")
    if period in {"not_started", "stopped_12_months"}:
        reasons.append(period)
    reasons.extend(declarations.get("surgical_history", []))
    return reasons


def reliability_hints(declarations: dict) -> list[str]:
    hormones = declarations.get("medication", ["unknown"])
    hints = []
    if set(hormones).intersection({"hormonal_contraception", "hormone_therapy"}):
        hints.append("hormonal_medication_declared")
    if "copper_iud" in hormones:
        hints.append("copper_iud_declared")
    if "recent_hormonal_stop" in hormones:
        hints.append("recent_hormonal_stop_declared")
    if "unknown" in hormones:
        hints.append("medication_status_unknown")
    if declarations.get("period_status") in {None, "unknown"}:
        hints.append("period_status_unknown")
    if declarations.get("pregnancy_status") in {None, "unknown"}:
        hints.append("pregnancy_status_unknown")
    return hints


def onboarding_profile(request: OnboardingRequest, today: date) -> Profile:
    if not request.consent:
        raise ValueError("consent is required to create a profile")
    age = age_at(request.dob, today)
    if request.last_period_start and not request.dob <= request.last_period_start <= today:
        raise ValueError("last period start must be between birth date and today")
    declarations = {
        "pregnancy_status": request.pregnancy_status,
        "period_status": request.period_status,
        "medication": sorted(set(request.medication_context)) if request.medication_context else None,
        "surgical_history": sorted(set(request.surgery_context)) if request.surgery_context is not None else None,
        "condition": sorted(set(request.condition_context)) if request.condition_context is not None else None,
    }
    declarations = {kind: value for kind, value in declarations.items() if value is not None}
    reasons = scope_reasons(age, declarations)
    user = None
    contexts = []
    if age >= 13:
        user = User(
            id=uuid4(), nickname=request.nickname, dob=request.dob, adolescent_mode=age < 18,
            consent_version=request.consent_version, consent_at=datetime.now(UTC),
        )
        contexts = [
            UserContext(id=uuid4(), user_id=user.id, kind=kind, value_json=value,
                        valid_from=today, source="onboarding")
            for kind, value in declarations.items()
        ]
    return Profile(
        user=user, age=age, scope_status="out_of_scope" if reasons else "eligible",
        scope_reasons=reasons, reliability_hints=reliability_hints(declarations), contexts=contexts,
    )


def active_declarations(contexts: list[UserContext], today: date) -> dict:
    return {
        context.kind: context.value_json
        for context in contexts
        if context.valid_from <= today and (context.valid_to is None or today <= context.valid_to)
    }


def current_profile(user: User, contexts: list[UserContext], today: date) -> Profile:
    age = age_at(user.dob, today)
    declarations = active_declarations(contexts, today)
    reasons = scope_reasons(age, declarations)
    return Profile(
        user=user.model_copy(update={"adolescent_mode": 13 <= age < 18}), age=age,
        scope_status="out_of_scope" if reasons else "eligible", scope_reasons=reasons,
        reliability_hints=reliability_hints(declarations), contexts=contexts,
    )
