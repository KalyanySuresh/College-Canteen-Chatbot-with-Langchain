from pathlib import Path
from typing import Any

from flask import Flask, jsonify, render_template, request

from rag_new import MENU_ITEMS, MENU_TEXT, answer_question


ROOT = Path(__file__).resolve().parent
app = Flask(
    __name__,
    template_folder=str(ROOT / "templates"),
    static_folder=str(ROOT / "static"),
)


@app.get("/")
def index() -> str:
    return render_template("index.html")


@app.get("/api/menu")
def get_menu() -> Any:
    return jsonify({"items": MENU_ITEMS, "source": "canteen.txt"})


@app.post("/chat")
def chat() -> Any:
    payload = request.get_json(silent=True)
    if not isinstance(payload, dict):
        return jsonify({"error": "Send a JSON object with a question."}), 400

    question = payload.get("question")
    if not isinstance(question, str) or not question.strip():
        return jsonify({"error": "Please enter a question."}), 400
    if len(question) > 1000:
        return jsonify({"error": "Questions must be 1,000 characters or fewer."}), 400

    raw_history = payload.get("history", [])
    if not isinstance(raw_history, list):
        return jsonify({"error": "Conversation history must be a list."}), 400

    history: list[dict[str, str]] = []
    for item in raw_history[-8:]:
        if not isinstance(item, dict):
            continue
        role = item.get("role")
        content = item.get("content")
        if role in {"user", "assistant"} and isinstance(content, str):
            history.append({"role": role, "content": content[:1000]})

    try:
        answer = answer_question(question.strip(), history=history, menu_text=MENU_TEXT)
    except Exception:
        app.logger.exception("The canteen chatbot failed to answer a request.")
        return (
            jsonify(
                {
                    "error": (
                        "I couldn't connect to the canteen assistant. Please make "
                        "sure Ollama is running with the llama3.2 model, then try again."
                    )
                }
            ),
            503,
        )

    return jsonify({"answer": answer})


if __name__ == "__main__":
    app.run(host="127.0.0.1", port=5000, debug=False)
