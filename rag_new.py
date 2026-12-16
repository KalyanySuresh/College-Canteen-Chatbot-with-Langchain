import re
from difflib import SequenceMatcher
from pathlib import Path
from typing import Any

from langchain_core.messages import AIMessage, HumanMessage
from langchain_core.prompts import ChatPromptTemplate, MessagesPlaceholder
from langchain_core.output_parsers import StrOutputParser
from langchain_ollama import ChatOllama


MENU_PATH = Path(__file__).with_name("canteen.txt")
MENU_TEXT = MENU_PATH.read_text(encoding="utf-8")
menu = MENU_TEXT

CATEGORY_SECTIONS = {
    "BREAKFAST AND SOUTH INDIAN SPECIALITIES": "Breakfast & South Indian",
    "SNACKS AND QUICK BITES": "Snacks & Quick Bites",
    "VEGETARIAN LUNCH AND MAIN COURSE": "Vegetarian Lunch",
    "ALFAHM AND GRILLED CHICKEN": "Alfahm & Grilled Chicken",
    "CHICKEN CURRIES AND SPECIALITIES": "Non-Vegetarian Specialities",
    "BIRIYANI AND RICE SPECIALITIES": "Biriyani & Rice",
    "ROTI AND INDIAN BREADS": "Roti & Indian Breads",
    "PASTA AND CONTINENTAL FOOD": "Pasta & Continental",
    "DESSERTS AND SWEET SPECIALITIES": "Desserts",
    "COFFEE AND SPECIAL BEVERAGES": "Coffee & Beverages",
}

ENTRY_PATTERN = re.compile(
    r"^(?:Breakfast|Snack|Lunch|Special|Main Course|Biriyani|Rice|Bread|"
    r"Pasta|Continental|Dessert|Beverage):\s*(.*?)\s+costs\s+Rs\.\s*(\d+)\.?$",
    re.IGNORECASE,
)
MEAT_PATTERN = re.compile(r"\b(chicken|beef|egg)\b", re.IGNORECASE)


def parse_menu(menu_text: str = MENU_TEXT) -> list[dict[str, Any]]:
    """Extract priced dishes from the menu without adding inferred items."""
    items: list[dict[str, Any]] = []
    current_category = ""

    for line in menu_text.splitlines():
        heading = line.strip().upper()
        if heading in CATEGORY_SECTIONS:
            current_category = CATEGORY_SECTIONS[heading]
            continue

        match = ENTRY_PATTERN.match(line.strip())
        if not match or not current_category:
            continue

        name, price = match.groups()
        if current_category in {"Vegetarian Lunch", "Breakfast & South Indian"}:
            dietary = "veg"
        elif current_category in {
            "Non-Vegetarian Specialities",
            "Alfahm & Grilled Chicken",
        } or MEAT_PATTERN.search(name):
            dietary = "non-veg"
        elif re.search(r"\bveg\b", name, re.IGNORECASE):
            dietary = "veg"
        else:
            dietary = "unspecified"

        items.append(
            {
                "name": name,
                "price": int(price),
                "category": current_category,
                "dietary": dietary,
            }
        )

    return items


MENU_ITEMS = parse_menu()

llm = ChatOllama(model="llama3.2", temperature=0)
prompt = ChatPromptTemplate.from_messages(
    [
        (
            "system",
            "You are the friendly ASIET Canteen food assistant. Answer using only "
            "the supplied menu. Never invent dishes, prices, ingredients, "
            "availability, specials, or other facts. The menu does not provide "
            "real-time availability or today's specials, so say you cannot "
            "confirm those. If information is not in the menu, say so plainly. "
            "Write prices exactly as Rs. 45 and keep answers concise.\n\n"
            "Menu:\n{menu}",
        ),
        MessagesPlaceholder(variable_name="history"),
        ("human", "{question}"),
    ]
)
chain = prompt | llm | StrOutputParser()


def _words(value: str) -> list[str]:
    return re.findall(r"[a-z0-9]+", value.casefold())


def _contains_phrase(words: list[str], phrase: list[str]) -> bool:
    if not phrase or len(phrase) > len(words):
        return False
    return any(
        words[index : index + len(phrase)] == phrase
        for index in range(len(words) - len(phrase) + 1)
    )


def _price_target(question: str) -> str | None:
    patterns = (
        r"(?:price|cost)\s+(?:of|for)\s+(.+)",
        r"how\s+much\s+(?:is|does)\s+(.+?)(?:\s+cost)?$",
        r"what(?:'s| is)\s+the\s+price\s+of\s+(.+)",
    )
    for pattern in patterns:
        match = re.search(pattern, question, re.IGNORECASE)
        if match:
            target = match.group(1).strip(" .?!")
            target = re.sub(r"^(?:the|a|an)\s+", "", target, flags=re.IGNORECASE)
            target = re.sub(r"\s+(?:please|thanks)$", "", target, flags=re.IGNORECASE)
            return target
    return None


def _price_answer(question: str) -> str | None:
    target = _price_target(question)
    if target is None:
        return None

    target_words = _words(target)
    if not target_words:
        return None

    exact_matches = [
        item
        for item in MENU_ITEMS
        if _words(item["name"]) == target_words
    ]
    if len(exact_matches) == 1:
        item = exact_matches[0]
        return f'{item["name"]} costs Rs. {item["price"]}.'

    mentioned_items = [
        item for item in MENU_ITEMS if _contains_phrase(target_words, _words(item["name"]))
    ]
    if 1 < len(mentioned_items) <= 8:
        return "Here are the matching menu prices:\n" + "\n".join(
            f'- {item["name"]}: Rs. {item["price"]}'
            for item in mentioned_items
        )
    if len(mentioned_items) > 8:
        return "I found several matching dishes. Which specific item would you like the price for?"

    if not exact_matches:
        normalized_target = " ".join(target_words)
        best_match = max(
            MENU_ITEMS,
            key=lambda item: SequenceMatcher(
                None, normalized_target, " ".join(_words(item["name"]))
            ).ratio(),
        )
        similarity = SequenceMatcher(
            None, normalized_target, " ".join(_words(best_match["name"]))
        ).ratio()
        if similarity >= 0.84:
            exact_matches = [best_match]

    if len(exact_matches) == 1:
        item = exact_matches[0]
        return f'{item["name"]} costs Rs. {item["price"]}.'
    if exact_matches:
        return "Here are the matching menu prices:\n" + "\n".join(
            f'- {item["name"]}: Rs. {item["price"]}'
            for item in exact_matches[:8]
        )
    return "I couldn't find that item in the menu, so I can't confirm its price."


def _category_answer(question: str) -> str | None:
    query = question.casefold()
    if "today" in query or "available now" in query or "right now" in query:
        lead_in = "I can't confirm today's specials or live availability. "
    else:
        lead_in = ""

    category_names = list(dict.fromkeys(item["category"] for item in MENU_ITEMS))
    if "vegetarian" in query or "vegan" in query:
        if "lunch" in query:
            selected_items = [
                item for item in MENU_ITEMS if item["category"] == "Vegetarian Lunch"
            ]
            selected_category = "Vegetarian Lunch"
        else:
            selected_items = [item for item in MENU_ITEMS if item["dietary"] == "veg"]
            selected_category = "vegetarian options"
    elif "chicken" in query and any(
        word in query for word in ("menu", "option", "dish", "special")
    ):
        selected_items = [
            item
            for item in MENU_ITEMS
            if "chicken" in item["name"].casefold()
            or item["category"] == "Alfahm & Grilled Chicken"
        ]
        selected_category = "chicken specialities"
    else:
        selected_items = []
        selected_category = ""

    aliases = {
        "Breakfast & South Indian": ("breakfast", "south indian", "dosa", "idli"),
        "Snacks & Quick Bites": ("snack", "quick bite", "puff", "samosa"),
        "Vegetarian Lunch": ("vegetarian lunch", "veg lunch", "lunch"),
        "Non-Vegetarian Specialities": (
            "chicken special",
            "chicken curry",
            "non-vegetarian",
            "non vegetarian",
        ),
        "Alfahm & Grilled Chicken": ("alfahm", "grilled chicken"),
        "Biriyani & Rice": ("biriyani", "biryani", "rice"),
        "Roti & Indian Breads": ("roti", "bread", "porotta", "naan"),
        "Pasta & Continental": ("pasta", "continental"),
        "Desserts": ("dessert", "sweet", "waffle", "cake"),
        "Coffee & Beverages": ("beverage", "drink", "coffee", "tea", "juice", "shake"),
    }

    if not selected_items:
        category = next(
            (
                category
                for category in category_names
                if any(alias in query for alias in aliases.get(category, ()))
            ),
            None,
        )
        if category:
            selected_items = [
                item for item in MENU_ITEMS if item["category"] == category
            ]
            selected_category = category
    if not selected_items:
        return None

    return (
        f'{lead_in}Here are the items listed under {selected_category} on the menu:\n'
        + "\n".join(
            f'- {item["name"]}: Rs. {item["price"]}'
            for item in selected_items
        )
    )


def answer_question(
    question: str,
    history: list[dict[str, str]] | None = None,
    menu_text: str = MENU_TEXT,
) -> str:
    normalized = question.strip().casefold()
    if normalized in {"hi", "hello", "hey", "good morning", "good afternoon"}:
        return "Hello! I'm your ASIET Canteen food assistant. What would you like to explore?"
    if normalized in {"bye", "goodbye", "exit", "quit"}:
        return "Goodbye! Hope you find something delicious at the canteen."

    price_answer = _price_answer(question)
    if price_answer is not None:
        return price_answer

    category_answer = _category_answer(question)
    if category_answer is not None:
        return category_answer

    history_messages = []
    for message in (history or [])[-8:]:
        content = message.get("content", "").strip()
        if not content:
            continue
        if message.get("role") == "user":
            history_messages.append(HumanMessage(content=content))
        elif message.get("role") == "assistant":
            history_messages.append(AIMessage(content=content))

    return chain.invoke(
        {
            "menu": menu_text,
            "history": history_messages,
            "question": question.strip(),
        }
    )


def run_terminal_chat() -> None:
    print("ASIET Canteen Bot - type 'exit' to stop\n")
    while True:
        try:
            question = input("You: ").strip()
        except (EOFError, KeyboardInterrupt):
            print("\nBot: Goodbye!")
            break
        if question.casefold() in {"exit", "quit"}:
            print("Bot: Goodbye!")
            break
        if not question:
            continue
        print("Bot:", answer_question(question), "\n")


if __name__ == "__main__":
    run_terminal_chat()
