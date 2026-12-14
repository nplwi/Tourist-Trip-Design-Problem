"""Parameter tuning experiment and presentation chart generator for TTDP GA."""

import json
from pathlib import Path

import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
import numpy as np

from main import plot_routes
from src.baseline import run_greedy_baseline
from src.decoder import build_matrices, load_pois
from src.ga import GAConfig, GAResult, run_ga
from src.models import TripConfig


def main() -> None:
    base_dir = Path(__file__).resolve().parent
    data_path = base_dir / "data" / "poi_semarang.csv"
    assets_dir = base_dir / "assets_presentasi"
    assets_dir.mkdir(parents=True, exist_ok=True)

    pois = load_pois(str(data_path))
    trip_config = TripConfig(
        num_days=2,
        start_time="08:00",
        end_time="18:00",
        b_max=350000.0,
        transport_cost_per_km=3000.0,
        speed_kmh=30.0,
        travel_weight=0.001,
    )
    dist_matrix, time_matrix = build_matrices(pois, speed_kmh=trip_config.speed_kmh)
    greedy_result = run_greedy_baseline(pois, dist_matrix, time_matrix, trip_config)

    scenarios: list[tuple[str, GAConfig]] = [
        (
            "Skenario 1\n(Pop=40, Gen=100,\nCX=0.70, Mut=0.10)",
            GAConfig(
                population_size=40,
                generations=100,
                crossover_rate=0.70,
                mutation_rate=0.10,
                tournament_size=3,
                elitism_count=2,
            ),
        ),
        (
            "Skenario 2 (Utama)\n(Pop=80, Gen=150,\nCX=0.85, Mut=0.25)",
            GAConfig(
                population_size=80,
                generations=150,
                crossover_rate=0.85,
                mutation_rate=0.25,
                tournament_size=3,
                elitism_count=2,
            ),
        ),
        (
            "Skenario 3\n(Pop=80, Gen=150,\nCX=0.80, Mut=0.40)",
            GAConfig(
                population_size=80,
                generations=150,
                crossover_rate=0.80,
                mutation_rate=0.40,
                tournament_size=3,
                elitism_count=2,
            ),
        ),
        (
            "Skenario 4\n(Pop=120, Gen=200,\nCX=0.90, Mut=0.20)",
            GAConfig(
                population_size=120,
                generations=200,
                crossover_rate=0.90,
                mutation_rate=0.20,
                tournament_size=3,
                elitism_count=2,
            ),
        ),
    ]

    seeds = list(range(42, 52))  # 10 independent runs per scenario
    summary_records: list[dict] = []
    scenario_histories: list[tuple[str, np.ndarray]] = []
    overall_best_run: GAResult | None = None

    print("Menjalankan eksperimen Parameter Tuning (4 skenario x 10 seeds)...")
    for idx, (label, cfg) in enumerate(scenarios, start=1):
        runs: list[GAResult] = []
        for seed in seeds:
            res = run_ga(
                pois=pois,
                dist_matrix=dist_matrix,
                time_matrix=time_matrix,
                trip_config=trip_config,
                ga_config=cfg,
                seed=seed,
            )
            runs.append(res)
            if (
                overall_best_run is None
                or res.best_itinerary.fitness > overall_best_run.best_itinerary.fitness
            ):
                overall_best_run = res

        fitnesses = np.array([r.best_itinerary.fitness for r in runs])
        runtimes = np.array([r.runtime_sec for r in runs])
        best_run = max(runs, key=lambda r: r.best_itinerary.fitness)
        mean_curve = np.mean([r.best_fitness_history for r in runs], axis=0)
        scenario_histories.append((label.replace("\n", " "), mean_curve))

        rec = {
            "scenario_id": idx,
            "name": label.replace("\n", " "),
            "population_size": cfg.population_size,
            "generations": cfg.generations,
            "crossover_rate": cfg.crossover_rate,
            "mutation_rate": cfg.mutation_rate,
            "best_fitness": round(float(fitnesses.max()), 4),
            "mean_fitness": round(float(fitnesses.mean()), 4),
            "std_fitness": round(float(fitnesses.std()), 4),
            "avg_runtime_sec": round(float(runtimes.mean()), 4),
            "best_seed": best_run.seed,
            "best_travel_min": round(best_run.best_itinerary.total_travel_minutes, 2),
            "best_cost_idr": round(best_run.best_itinerary.total_cost, 2),
            "best_pois": len(best_run.best_itinerary.visited_ids),
        }
        summary_records.append(rec)
        print(
            f"  [{idx}] Pop={cfg.population_size:3d}, Gen={cfg.generations:3d}, "
            f"CX={cfg.crossover_rate:.2f}, Mut={cfg.mutation_rate:.2f} -> "
            f"Best={rec['best_fitness']:.4f}, Mean={rec['mean_fitness']:.4f} "
            f"+/- {rec['std_fitness']:.4f}, Runtime={rec['avg_runtime_sec']:.3f}s"
        )

    # Save tuning summary JSON
    summary_path = assets_dir / "tuning_summary.json"
    with summary_path.open("w", encoding="utf-8") as f:
        json.dump(
            {
                "greedy_baseline": {
                    "fitness": round(greedy_result.fitness, 4),
                    "total_rating": round(greedy_result.total_rating, 2),
                    "total_travel_minutes": round(greedy_result.total_travel_minutes, 2),
                    "total_cost_idr": round(greedy_result.total_cost, 2),
                    "total_pois": len(greedy_result.visited_ids),
                },
                "scenarios": summary_records,
            },
            f,
            indent=2,
            ensure_ascii=False,
        )

    # 1. Plot convergence comparison across all 4 scenarios
    plt.figure(figsize=(10, 5.5))
    colors = ["#7f7f7f", "#1f77b4", "#ff7f0e", "#9467bd"]
    for (name, curve), color in zip(scenario_histories, colors):
        gens = np.arange(1, len(curve) + 1)
        plt.plot(gens, curve, label=name, color=color, linewidth=2.2)

    plt.axhline(
        y=greedy_result.fitness,
        color="#2ca02c",
        linestyle="--",
        linewidth=2.0,
        label=f"Greedy Baseline ({greedy_result.fitness:.4f})",
    )
    plt.title(
        "Perbandingan Kurva Konvergensi Rata-Rata (10 Runs) Antar Skenario Parameter",
        fontsize=12,
        fontweight="bold",
    )
    plt.xlabel("Generasi", fontsize=11)
    plt.ylabel("Rata-Rata Best Fitness", fontsize=11)
    plt.grid(True, linestyle=":", alpha=0.6)
    plt.legend(loc="lower right", fontsize=8.5)
    plt.tight_layout()
    plt.savefig(assets_dir / "tuning_convergence.png", dpi=300)
    plt.close()

    # 2. Plot Mean & Best Fitness + Runtime per Scenario
    fig, (ax1, ax2) = plt.subplots(1, 2, figsize=(12, 5))
    x = np.arange(len(summary_records))
    short_labels = [f"Skenario {r['scenario_id']}" for r in summary_records]
    means = [r["mean_fitness"] for r in summary_records]
    stds = [r["std_fitness"] for r in summary_records]
    bests = [r["best_fitness"] for r in summary_records]
    rts = [r["avg_runtime_sec"] for r in summary_records]

    width = 0.35
    ax1.bar(x - width / 2, means, width, yerr=stds, capsize=4, label="Mean Fitness (±Std)", color="#4c72b0")
    ax1.bar(x + width / 2, bests, width, label="Best Fitness", color="#55a868")
    ax1.axhline(
        y=greedy_result.fitness,
        color="#c44e52",
        linestyle="--",
        linewidth=1.5,
        label=f"Greedy ({greedy_result.fitness:.4f})",
    )
    ax1.set_title("Perbandingan Fitness per Skenario Tuning", fontweight="bold")
    ax1.set_xticks(x)
    ax1.set_xticklabels(short_labels)
    ax1.set_ylabel("Fitness")
    ax1.set_ylim(60, 69.5)
    ax1.grid(axis="y", linestyle=":", alpha=0.6)
    ax1.legend(loc="lower right", fontsize=8.5)

    bars = ax2.bar(x, rts, width=0.5, color=["#7f7f7f", "#1f77b4", "#ff7f0e", "#9467bd"])
    ax2.set_title("Rata-Rata Runtime Komputasi (10 Runs)", fontweight="bold")
    ax2.set_xticks(x)
    ax2.set_xticklabels(short_labels)
    ax2.set_ylabel("Waktu Eksekusi (detik)")
    ax2.grid(axis="y", linestyle=":", alpha=0.6)
    for bar, val in zip(bars, rts):
        ax2.text(
            bar.get_x() + bar.get_width() / 2,
            val + 0.06,
            f"{val:.2f}s",
            ha="center",
            va="bottom",
            fontsize=9,
            fontweight="bold",
        )

    plt.tight_layout()
    plt.savefig(assets_dir / "tuning_comparison.png", dpi=300)
    plt.close()

    # 3. Plot GA Best vs Greedy Baseline (Travel Time & Cost Savings)
    assert overall_best_run is not None
    best_it = overall_best_run.best_itinerary
    fig, axes = plt.subplots(1, 3, figsize=(12, 4.2))
    methods = ["Greedy Baseline", "GA Terbaik"]
    colors_cmp = ["#dd8452", "#4c72b0"]

    # Fitness
    vals_fit = [greedy_result.fitness, best_it.fitness]
    axes[0].bar(methods, vals_fit, color=colors_cmp, width=0.5)
    axes[0].set_title("Nilai Fitness (Lebih Tinggi Lebih Baik)", fontweight="bold", fontsize=10)
    axes[0].set_ylim(67.5, 68.0)
    for i, v in enumerate(vals_fit):
        axes[0].text(i, v + 0.015, f"{v:.4f}", ha="center", fontweight="bold", fontsize=9.5)

    # Travel time
    vals_time = [greedy_result.total_travel_minutes, best_it.total_travel_minutes]
    axes[1].bar(methods, vals_time, color=colors_cmp, width=0.5)
    axes[1].set_title("Total Waktu Tempuh (Menit)", fontweight="bold", fontsize=10)
    axes[1].set_ylim(0, 140)
    for i, v in enumerate(vals_time):
        axes[1].text(i, v + 3, f"{v:.1f} mnt", ha="center", fontweight="bold", fontsize=9.5)

    # Total cost
    vals_cost = [greedy_result.total_cost / 1000.0, best_it.total_cost / 1000.0]
    axes[2].bar(methods, vals_cost, color=colors_cmp, width=0.5)
    axes[2].set_title("Total Biaya (Ribu Rupiah)", fontweight="bold", fontsize=10)
    axes[2].set_ylim(0, 380)
    for i, v in enumerate(vals_cost):
        axes[2].text(i, v + 8, f"Rp {v:,.1f}k", ha="center", fontweight="bold", fontsize=9.5)

    for ax in axes:
        ax.grid(axis="y", linestyle=":", alpha=0.6)

    plt.suptitle("Perbandingan Efisiensi Rute: GA Terbaik vs Greedy Baseline (15 POI, Rating 68.0)", fontweight="bold", y=1.02)
    plt.tight_layout()
    plt.savefig(assets_dir / "ga_vs_greedy_metrics.png", dpi=300, bbox_inches="tight")
    plt.close()

    # 4. High-res Route Plot in assets_presentasi
    plot_routes(assets_dir / "route_plot.png", pois, best_it)
    print(f"\nSemua grafik dan ringkasan disimpan di: {assets_dir}")


if __name__ == "__main__":
    main()
