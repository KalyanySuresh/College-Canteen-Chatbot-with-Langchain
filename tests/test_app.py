import unittest
from unittest.mock import Mock, patch

from app import app
from rag_new import MENU_ITEMS, answer_question


class CanteenChatbotTests(unittest.TestCase):
    def setUp(self) -> None:
        self.client = app.test_client()

    def test_menu_is_parsed_from_canteen_file(self) -> None:
        self.assertEqual(len(MENU_ITEMS), 94)
        dosa = next(item for item in MENU_ITEMS if item["name"] == "Masala Dosa")
        self.assertEqual(dosa["price"], 80)

    def test_price_lookup_handles_a_small_spelling_error(self) -> None:
        self.assertEqual(
            answer_question("What is the price of masala dosaa?"),
            "Masala Dosa costs Rs. 80.",
        )

    def test_price_comparison_lists_both_exact_menu_prices(self) -> None:
        answer = answer_question(
            "Compare the price of Masala Dosa and Poori with Potato Masala."
        )
        self.assertIn("Masala Dosa: Rs. 80", answer)
        self.assertIn("Poori with Potato Masala: Rs. 45", answer)

    def test_today_query_does_not_claim_live_availability(self) -> None:
        answer = answer_question("Explore today's lunch options.")
        self.assertIn("can't confirm today's specials or live availability", answer)
        self.assertIn("Kerala Meals: Rs. 80", answer)

    def test_menu_endpoint_returns_all_priced_items(self) -> None:
        response = self.client.get("/api/menu")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(len(response.get_json()["items"]), 94)

    def test_chat_endpoint_validates_and_answers_price_questions(self) -> None:
        response = self.client.post(
            "/chat", json={"question": "How much is Coffee?"}
        )
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.get_json()["answer"], "Coffee costs Rs. 15.")
        self.assertEqual(
            self.client.post("/chat", json={"question": " "}).status_code,
            400,
        )

    def test_open_question_receives_bounded_conversation_history(self) -> None:
        history = [{"role": "user", "content": "Do you have parcel service?"}]
        fake_chain = Mock()
        fake_chain.invoke.return_value = "Yes, parcel service is available."
        with patch("rag_new.chain", fake_chain):
            response = self.client.post(
                "/chat",
                json={
                    "question": "Does it cost extra?",
                    "history": history,
                },
            )

        self.assertEqual(response.status_code, 200)
        self.assertEqual(
            fake_chain.invoke.call_args.args[0]["history"][0].content,
            "Do you have parcel service?",
        )


if __name__ == "__main__":
    unittest.main()
