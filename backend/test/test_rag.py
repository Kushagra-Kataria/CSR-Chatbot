from app.services.retrieval import retrieve_chunks
from app.services.llm import generate_answer

if __name__ == "__main__":
    query = "What are the rules regarding acceptance of gifts by government employees?"

    chunks = retrieve_chunks(query, top_k=5)

    answer = generate_answer(query, chunks)

    print("\n\n===== FINAL ANSWER =====\n")
    print(answer)