from retrieval import retrieve_chunks
from rich.console import Console
from rich.table import Table

console = Console()

# -----------------------------
# TEST QUERIES
# -----------------------------

queries = [

    {
        "query": "rules regarding acceptance of gifts",
        "relevant_sources": ["Volume-1-Part-2.pdf"]
    },

    {
        "query": "joining time rules for government employees",
        "relevant_sources": ["Volume-I-Part-I.pdf"]
    },

    {
        "query": "what are the different types of travelling allowances",
        "relevant_sources": ["Vol-3.pdf"]
    },

    {
        "query": "conditions for granting permanent travelling allowance",
        "relevant_sources": ["Vol-3.pdf"]
    },

    {
        "query": "when can permanent travelling allowance be reduced",
        "relevant_sources": ["Vol-3.pdf"]
    },

    {
        "query": "when is permanent travelling allowance not admissible",
        "relevant_sources": ["Vol-3.pdf"]
    },

    {
        "query": "rules for conveyance allowance for government employees",
        "relevant_sources": ["Vol-3.pdf"]
    },

    {
        "query": "definition of daily allowance for government employees",
        "relevant_sources": ["Vol-3.pdf"]
    },

    {
        "query": "how is mileage allowance calculated",
        "relevant_sources": ["Vol-3.pdf"]
    },

    {
        "query": "what is considered the shortest route for mileage allowance",
        "relevant_sources": ["Vol-3.pdf"]
    },

    {
        "query": "definition of duty point for government employee travel",
        "relevant_sources": ["Vol-3.pdf"]
    },

    {
        "query": "entitlement of government employees to travel by rail",
        "relevant_sources": ["Vol-3.pdf"]
    },

    {
        "query": "rules for travelling by road for government employees",
        "relevant_sources": ["Vol-3.pdf"]
    },

    {
        "query": "classification of cities for daily allowance",
        "relevant_sources": ["Vol-3.pdf"]
    },

    {
        "query": "hotel reimbursement rules for government employees on tour",
        "relevant_sources": ["Vol-3.pdf"]
    },

    {
        "query": "road mileage rates for government employees",
        "relevant_sources": ["Vol-3.pdf"]
    },

    {
        "query": "conditions for drawing conveyance allowance during leave",
        "relevant_sources": ["Vol-3.pdf"]
    },

    {
        "query": "rules for travelling allowance during official tour",
        "relevant_sources": ["Vol-3.pdf"]
    },

    {
        "query": "allowances for government employees travelling on transfer",
        "relevant_sources": ["Vol-3.pdf"]
    },

    {
        "query": "rules regarding journey for training for government employees",
        "relevant_sources": ["Vol-3.pdf"]
    }

]

precision_total = 0
recall_total = 0
mrr_total = 0

table = Table(title="CSR Retrieval Evaluation")

table.add_column("Query", style="cyan")
table.add_column("Precision", justify="center")
table.add_column("Recall", justify="center")
table.add_column("MRR", justify="center")

# -----------------------------
# EVALUATION LOOP
# -----------------------------

for q in queries:

    query = q["query"]
    relevant_sources = set(q["relevant_sources"])

    results = retrieve_chunks(query, top_k=5)

    retrieved_sources = [r["source"] for r in results]

    # Precision
    relevant_retrieved = sum(1 for s in retrieved_sources if s in relevant_sources)
    precision = relevant_retrieved / len(retrieved_sources)

    # Recall
    unique_retrieved = set(retrieved_sources)
    relevant_unique = len(unique_retrieved & relevant_sources)
    recall = relevant_unique / len(relevant_sources)

    # MRR
    rank = None
    for i, s in enumerate(retrieved_sources):
        if s in relevant_sources:
            rank = i + 1
            break

    mrr = 0 if rank is None else 1 / rank

    precision_total += precision
    recall_total += recall
    mrr_total += mrr

    table.add_row(
        query,
        f"{precision:.2f}",
        f"{recall:.2f}",
        f"{mrr:.2f}"
    )

# -----------------------------
# AVERAGES
# -----------------------------

n = len(queries)

avg_precision = precision_total / n
avg_recall = recall_total / n
avg_mrr = mrr_total / n

console.print(table)

console.print("\n[bold green]Average Metrics[/bold green]")
console.print(f"Precision: {avg_precision:.2f}")
console.print(f"Recall: {avg_recall:.2f}")
console.print(f"MRR: {avg_mrr:.2f}")