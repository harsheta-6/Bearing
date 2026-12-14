"""Portion examples for the three fictional sample histories."""

from collections import Counter
from typing import Literal

from app.contracts import Contract
from app.intelligence.invented import DEMO_DATE, demo_history
from app.intelligence.library import topics
from app.profiles import age_at

IRON = "https://ods.od.nih.gov/factsheets/Iron-HealthProfessional/"
FOOD = "https://www.nhs.uk/live-well/eat-well/food-guidelines-and-food-labels/the-eatwell-guide/"
BONE = "https://ods.od.nih.gov/factsheets/calcium-HealthProfessional/"
ACTIVITY = "https://www.who.int/publications/i/item/9789240015128/"


class Meal(Contract):
    title: str
    ingredients: dict[str, float]


class MealPreview(Contract):
    focus: str
    reason: str
    action: str
    source: str
    meals: list[Meal]
    swaps: list[Meal]
    shopping: dict[str, float]
    movement: list[str]
    movement_source: str = ACTIVITY
    review_status: Literal["pending"] = "pending"


# Household cups of prepared ingredients. Names and portions are recipe examples.
MAINS = [
    ("Dal, rice and peppers", "cooked lentils", "cooked rice", "sweet peppers"),
    ("Chickpea potato bowl", "cooked chickpeas", "cooked potatoes", "tomatoes"),
    ("Rajma and rice", "cooked kidney beans", "cooked rice", "tomatoes"),
    ("White bean and quinoa bowl", "cooked white beans", "cooked quinoa", "sweet peppers"),
    ("Split pea and carrot soup", "cooked split peas", "cooked carrots", "tomatoes"),
    ("Black bean potato skillet", "cooked black beans", "cooked potatoes", "sweet peppers"),
    ("Pea and millet bowl", "cooked peas", "cooked millet", "broccoli"),
    ("Pinto bean and corn bowl", "cooked pinto beans", "cooked corn", "sweet peppers"),
    ("Red lentil and pumpkin stew", "cooked lentils", "cooked pumpkin", "tomatoes"),
    ("Chickpea and broccoli rice", "cooked chickpeas", "cooked rice", "broccoli"),
    ("Kidney bean and corn salad", "cooked kidney beans", "cooked corn", "sweet peppers"),
    ("White bean potato soup", "cooked white beans", "cooked potatoes", "tomatoes"),
    ("Split pea millet bowl", "cooked split peas", "cooked millet", "broccoli"),
    ("Black bean and quinoa salad", "cooked black beans", "cooked quinoa", "tomatoes"),
    ("Green lentils with sweet potato", "cooked lentils", "cooked sweet potatoes", "broccoli"),
    ("Chickpea and pumpkin curry", "cooked chickpeas", "cooked pumpkin", "tomatoes"),
    ("Pinto bean and millet bowl", "cooked pinto beans", "cooked millet", "roasted zucchini"),
    ("Pinto beans and brown rice", "cooked pinto beans", "cooked brown rice", "tomatoes"),
    ("White bean and barley stew", "cooked white beans", "cooked barley", "cooked carrots"),
    ("White bean and greens bowl", "cooked white beans", "cooked millet", "cooked spinach"),
    ("Black beans and sweet potato", "cooked black beans", "cooked sweet potatoes", "tomatoes"),
    ("Black bean and squash bowl", "cooked black beans", "cooked pumpkin", "broccoli"),
    ("Brown rice and navy bean bowl", "cooked navy beans", "cooked brown rice", "sweet peppers"),
    ("Cannellini and cauliflower rice bowl", "cooked white beans", "cooked rice", "cooked cauliflower"),
    ("Chickpea beet and quinoa salad", "cooked chickpeas", "cooked quinoa", "cooked beetroot"),
    ("Kidney beans with roast vegetables", "cooked kidney beans", "cooked potatoes", "roasted zucchini"),
    ("Kidney bean and millet pilaf", "cooked kidney beans", "cooked millet", "cooked carrots"),
    ("Lentil and buckwheat bowl", "cooked lentils", "cooked buckwheat", "sweet peppers"),
    ("Red lentil and spinach rice", "cooked lentils", "cooked brown rice", "cooked spinach"),
    ("Split pea and corn bowl", "cooked split peas", "cooked corn", "broccoli"),
    ("Split pea and turnip stew", "cooked split peas", "cooked turnips", "tomatoes"),
    ("Pea and buckwheat salad", "cooked peas", "cooked buckwheat", "tomatoes"),
    ("Pea and barley soup", "cooked peas", "cooked barley", "cooked carrots"),
    ("Mung bean and rice bowl", "cooked mung beans", "cooked rice", "cooked spinach"),
    ("Mung bean and pumpkin stew", "cooked mung beans", "cooked pumpkin", "sweet peppers"),
    ("Black-eyed pea and rice bowl", "cooked black-eyed peas", "cooked brown rice", "cooked spinach"),
    ("Black-eyed peas with corn and peppers", "cooked black-eyed peas", "cooked corn", "sweet peppers"),
    ("Navy bean and quinoa bowl", "cooked navy beans", "cooked quinoa", "tomatoes"),
]
TOFU_MAINS = [
    ("Tofu and broccoli rice", "calcium-set tofu", "cooked rice", "broccoli"),
    ("Tofu and pepper quinoa", "calcium-set tofu", "cooked quinoa", "sweet peppers"),
    ("Tofu and potato skillet", "calcium-set tofu", "cooked potatoes", "tomatoes"),
    ("Tofu millet bowl", "calcium-set tofu", "cooked millet", "broccoli"),
]


def sample_meals(scenario, quality, exclude_soy):
    history = demo_history(scenario, quality)
    age = age_at(history.user.dob, DEMO_DATE)
    signals = topics(history.events, DEMO_DATE, age, scenario == "reproductive_pcos")
    items = MAINS
    if "iron" in signals:
        focus, reason, source = "Iron-rich meals", "This sample logged heavy flow and tiredness.", IRON
        action = "Try pairing a bean or lentil meal with peppers, tomatoes or citrus."
    elif "bone" in signals:
        focus, reason, source = "Bone and muscle", "This midlife sample also logged interrupted sleep.", BONE
        if not exclude_soy:
            items = TOFU_MAINS + MAINS
            action = "Check the tofu label for calcium and try a regular wake time."
        else:
            action = "Use the soy-free meal ideas and check food labels for calcium sources you already use."
    else:
        focus, reason, source = "Flexible meals", "This sample declares PCOS and records changing cycle lengths.", FOOD
        action = "Pick a meal that fits your routine and keep another as a swap."
    meals = [Meal(title=title, ingredients={base: 0.5, side: 0.5, veg: 0.5})
             for title, base, side, veg in items]
    shopping = Counter()
    for item in meals[:7]:
        shopping.update(item.ingredients)
    movement = (
        ["Try a 10-minute walk at a comfortable pace.",
         "On a different day, try a short chair-and-wall session. Start with one set of six chair rises and six wall pushes. Use a higher chair or stand closer to the wall to make it easier.",
         "If both movements feel comfortable on two occasions, try one or two more repetitions. Pause if you feel unwell."]
        if age >= 18 else ["Choose movement you enjoy, such as dancing or a walk with a friend."]
    )
    return MealPreview(focus=focus, reason=reason, action=action, source=source,
                       meals=meals[:7], swaps=meals[7:], shopping=dict(sorted(shopping.items())), movement=movement)


SampleScenario = Literal["adolescent", "reproductive_pcos", "hero"]
