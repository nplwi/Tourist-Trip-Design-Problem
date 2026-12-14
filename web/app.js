/**
 * UI Controller untuk Visualisasi Interaktif TTDP Semarang (Leaflet + Chart.js).
 */
(function () {
  const { POI_SEMARANG, DEFAULT_TRIP_CONFIG, DEFAULT_GA_CONFIG } = window.TTDPData;
  const {
    preparePois,
    buildMatrices,
    runGreedyBaseline,
    verifyConstraints,
    createGASession,
    minutesToTimeStr,
  } = window.TTDPEngine;

  const pois = preparePois(POI_SEMARANG);
  const DAY_COLORS = ["#2563eb", "#16a34a", "#9333ea", "#ea580c"];

  // DOM Elements
  const elPop = document.getElementById("popSize");
  const elGen = document.getElementById("generations");
  const elCx = document.getElementById("cxRate");
  const elMut = document.getElementById("mutRate");
  const elDays = document.getElementById("numDays");
  const elBudget = document.getElementById("budgetMax");
  const elSeed = document.getElementById("seedInput");
  const elToggleGreedy = document.getElementById("toggleGreedy");

  const btnLive = document.getElementById("btnLive");
  const btnInstant = document.getElementById("btnInstant");
  const btnReset = document.getElementById("btnReset");

  const genBadge = document.getElementById("genBadge");
  const constraintBadge = document.getElementById("constraintBadge");
  const runtimeInfo = document.getElementById("runtimeInfo");

  let animationTimer = null;
  let currentBestGA = null;
  let currentGreedy = null;
  let currentTripConfig = null;

  // Format currency IDR
  const formatIDR = (val) => `Rp ${Math.round(val).toLocaleString("id-ID")}`;

  // --- Initialize Leaflet Map ---
  const map = L.map("map").setView([-7.02, 110.42], 11.5);
  L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
    attribution: "&copy; OpenStreetMap contributors",
    maxZoom: 18,
  }).addTo(map);

  const baseMarkersLayer = L.layerGroup().addTo(map);
  const gaRouteLayer = L.layerGroup().addTo(map);
  const greedyRouteLayer = L.layerGroup().addTo(map);

  function renderBaseMarkers() {
    baseMarkersLayer.clearLayers();
    pois.forEach((p) => {
      if (p.id === 0) {
        const icon = L.divIcon({
          className: "hotel-marker-icon",
          html: "H",
          iconSize: [28, 28],
          iconAnchor: [14, 14],
        });
        L.marker([p.lat, p.lon], { icon, zIndexOffset: 500 })
          .bindPopup(
            `<strong>${p.name}</strong><br/>Depot Awal &amp; Akhir Harian (ID 0)<br/>Jam Operasi: 08:00–18:00`
          )
          .addTo(baseMarkersLayer);
      } else {
        L.circleMarker([p.lat, p.lon], {
          radius: 6,
          color: "#475569",
          weight: 1.5,
          fillColor: "#94a3b8",
          fillOpacity: 0.85,
        })
          .bindPopup(
            `<strong>[${p.id}] ${p.name}</strong><br/>` +
              `Rating: <b>${p.rating.toFixed(1)}</b> ★<br/>` +
              `Durasi: ${p.duration_min} menit<br/>` +
              `Jam Buka: ${p.open_hour} – ${p.close_hour}<br/>` +
              `Tiket: ${formatIDR(p.ticket_cost)}`
          )
          .addTo(baseMarkersLayer);
      }
    });
  }

  // --- Initialize Chart.js ---
  const ctx = document.getElementById("convergenceChart").getContext("2d");
  const convergenceChart = new Chart(ctx, {
    type: "line",
    data: {
      labels: [],
      datasets: [
        {
          label: "GA Best Fitness",
          data: [],
          borderColor: "#2563eb",
          backgroundColor: "rgba(37, 99, 235, 0.1)",
          borderWidth: 2.5,
          pointRadius: 0,
          tension: 0.15,
        },
        {
          label: "GA Average Fitness",
          data: [],
          borderColor: "#f97316",
          borderWidth: 1.8,
          pointRadius: 0,
          tension: 0.15,
        },
        {
          label: "Greedy Baseline",
          data: [],
          borderColor: "#16a34a",
          borderWidth: 2,
          borderDash: [6, 5],
          pointRadius: 0,
        },
      ],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      animation: false,
      interaction: { mode: "index", intersect: false },
      scales: {
        x: { title: { display: true, text: "Generasi" } },
        y: { title: { display: true, text: "Fitness" } },
      },
    },
  });

  function readConfigs() {
    const tripConfig = {
      ...DEFAULT_TRIP_CONFIG,
      num_days: Number(elDays.value),
      b_max: Number(elBudget.value),
    };
    const gaConfig = {
      ...DEFAULT_GA_CONFIG,
      population_size: Number(elPop.value),
      generations: Number(elGen.value),
      crossover_rate: Number(elCx.value),
      mutation_rate: Number(elMut.value),
    };
    const seed = Number(elSeed.value) || 48;
    return { tripConfig, gaConfig, seed };
  }

  function updateSliderLabels() {
    document.getElementById("popSizeVal").textContent = elPop.value;
    document.getElementById("generationsVal").textContent = elGen.value;
    document.getElementById("cxRateVal").textContent = Number(elCx.value).toFixed(2);
    document.getElementById("mutRateVal").textContent = Number(elMut.value).toFixed(2);
    document.getElementById("numDaysVal").textContent = `${elDays.value} Hari`;
    document.getElementById("budgetMaxVal").textContent = formatIDR(Number(elBudget.value));
  }

  function renderGARoutesOnMap(itinerary) {
    gaRouteLayer.clearLayers();
    if (!itinerary) return;

    itinerary.days.forEach((dayRoute, idx) => {
      if (dayRoute.visits.length === 0) return;
      const color = DAY_COLORS[idx % DAY_COLORS.length];
      const coords = [
        [pois[0].lat, pois[0].lon],
        ...dayRoute.visits.map((v) => [pois[v.poi_id].lat, pois[v.poi_id].lon]),
        [pois[0].lat, pois[0].lon],
      ];

      L.polyline(coords, { color, weight: 3.5, opacity: 0.85 }).addTo(gaRouteLayer);

      dayRoute.visits.forEach((v, seqIdx) => {
        const p = pois[v.poi_id];
        const seqIcon = L.divIcon({
          className: "poi-seq-icon",
          html: `${seqIdx + 1}`,
          iconSize: [22, 22],
          iconAnchor: [11, 11],
        });
        const marker = L.marker([p.lat, p.lon], { icon: seqIcon })
          .bindPopup(
            `<strong>Hari ${dayRoute.day} — Urutan #${seqIdx + 1}</strong><br/>` +
              `[${p.id}] ${p.name}<br/>` +
              `Rating: ${p.rating.toFixed(1)} ★<br/>` +
              `Tiba: ${minutesToTimeStr(v.arrival_min)} | Kunjungan: ${minutesToTimeStr(v.start_visit_min)}–${minutesToTimeStr(v.departure_min)}<br/>` +
              `Tiket: ${formatIDR(v.ticket_cost)}`
          )
          .addTo(gaRouteLayer);

        // Apply day color dynamically
        const el = marker.getElement();
        if (el) el.style.backgroundColor = color;
      });
    });
  }

  function renderGreedyRoutesOnMap(greedyItinerary) {
    greedyRouteLayer.clearLayers();
    if (!elToggleGreedy.checked || !greedyItinerary) return;

    greedyItinerary.days.forEach((dayRoute) => {
      if (dayRoute.visits.length === 0) return;
      const coords = [
        [pois[0].lat, pois[0].lon],
        ...dayRoute.visits.map((v) => [pois[v.poi_id].lat, pois[v.poi_id].lon]),
        [pois[0].lat, pois[0].lon],
      ];
      L.polyline(coords, {
        color: "#f59e0b",
        weight: 2.8,
        dashArray: "8, 6",
        opacity: 0.85,
      }).addTo(greedyRouteLayer);
    });
  }

  function updateMetricCards(gaItinerary, greedyItinerary, tripConfig) {
    if (greedyItinerary) {
      document.getElementById("greedyFitness").textContent = greedyItinerary.fitness.toFixed(4);
      document.getElementById("greedyRating").textContent = greedyItinerary.total_rating.toFixed(1);
      document.getElementById("greedyPois").textContent = `${greedyItinerary.visited_ids.length} / ${pois.length - 1}`;
      document.getElementById("greedyTravel").textContent = `${greedyItinerary.total_travel_minutes.toFixed(1)} mnt (${greedyItinerary.total_distance_km.toFixed(1)} km)`;
      document.getElementById("greedyCost").textContent = formatIDR(greedyItinerary.total_cost);
    }

    if (gaItinerary) {
      const check = verifyConstraints(gaItinerary, pois, tripConfig);
      document.getElementById("gaFitness").textContent = gaItinerary.fitness.toFixed(4);
      document.getElementById("gaRating").textContent = gaItinerary.total_rating.toFixed(1);
      document.getElementById("gaPois").textContent = `${gaItinerary.visited_ids.length} / ${pois.length - 1}`;
      document.getElementById("gaTravel").textContent = `${gaItinerary.total_travel_minutes.toFixed(1)} mnt (${gaItinerary.total_distance_km.toFixed(1)} km)`;
      document.getElementById("gaCost").textContent = formatIDR(gaItinerary.total_cost);

      const gaValidTag = document.getElementById("gaValidTag");
      gaValidTag.textContent = check.valid ? "100% Valid" : "Pelanggaran!";
      gaValidTag.className = `badge ${check.valid ? "badge-success" : "badge-danger"}`;

      constraintBadge.textContent = check.valid ? "Constraints: 100% Valid" : "Constraints: Error";
      constraintBadge.className = `badge ${check.valid ? "badge-success" : "badge-danger"}`;
    }
  }

  function renderItineraryTable(itinerary, tripConfig) {
    const container = document.getElementById("itineraryContainer");
    const summaryEl = document.getElementById("itinerarySummary");
    if (!itinerary) {
      container.innerHTML = "";
      summaryEl.textContent = "Klik Jalankan Optimasi untuk melihat rute";
      return;
    }

    summaryEl.textContent =
      `Total ${itinerary.visited_ids.length} POI dikunjungi | ` +
      `Total Biaya: ${formatIDR(itinerary.total_cost)} / ${formatIDR(tripConfig.b_max)}`;

    container.innerHTML = itinerary.days
      .map((dayRoute, idx) => {
        const color = DAY_COLORS[idx % DAY_COLORS.length];
        const rows = dayRoute.visits
          .map((v, seqIdx) => {
            const p = pois[v.poi_id];
            const waitBadge =
              v.wait_min > 0.5
                ? `<span class="wait-pill">Tunggu ${Math.round(v.wait_min)} mnt</span>`
                : "-";
            return `
              <tr>
                <td><strong>#${seqIdx + 1}</strong></td>
                <td>[${v.poi_id}] ${v.name}</td>
                <td>${p.rating.toFixed(1)} ★</td>
                <td>${minutesToTimeStr(v.arrival_min)}</td>
                <td>${waitBadge}</td>
                <td>${minutesToTimeStr(v.start_visit_min)} – ${minutesToTimeStr(v.departure_min)}</td>
                <td>${v.travel_distance_km.toFixed(2)} km (${v.travel_time_min.toFixed(1)} mnt)</td>
                <td>${formatIDR(v.ticket_cost)}</td>
              </tr>`;
          })
          .join("");

        return `
          <div class="day-block">
            <div class="day-block-header" style="background:${color}">
              <span>Hari ${dayRoute.day} (${dayRoute.visits.length} Destinasi)</span>
              <span>Rating: ${dayRoute.day_rating.toFixed(1)} | Jarak: ${dayRoute.day_distance_km.toFixed(2)} km | Pulang Hotel: ${minutesToTimeStr(dayRoute.end_at_hotel_min)} | Biaya: ${formatIDR(dayRoute.day_cost)}</span>
            </div>
            <div class="table-scroll">
              <table class="itinerary-table">
                <thead>
                  <tr>
                    <th>Urutan</th>
                    <th>Destinasi Wisata</th>
                    <th>Rating</th>
                    <th>Jam Tiba</th>
                    <th>Waktu Tunggu</th>
                    <th>Jam Kunjungan</th>
                    <th>Jarak &amp; Waktu Tempuh</th>
                    <th>Tiket</th>
                  </tr>
                </thead>
                <tbody>
                  ${rows || '<tr><td colspan="8">Tidak ada destinasi terjadwal</td></tr>'}
                </tbody>
              </table>
            </div>
          </div>`;
      })
      .join("");
  }

  function updateChart(bestHist, avgHist, greedyFitness) {
    convergenceChart.data.labels = bestHist.map((_, i) => i + 1);
    convergenceChart.data.datasets[0].data = bestHist;
    convergenceChart.data.datasets[1].data = avgHist;
    convergenceChart.data.datasets[2].data = bestHist.map(() => greedyFitness);
    convergenceChart.update();
  }

  function setRunningState(running) {
    btnLive.disabled = running;
    btnInstant.disabled = running;
    elPop.disabled = running;
    elGen.disabled = running;
    elCx.disabled = running;
    elMut.disabled = running;
    elDays.disabled = running;
    elBudget.disabled = running;
    elSeed.disabled = running;
  }

  function stopAnimation() {
    if (animationTimer !== null) {
      clearTimeout(animationTimer);
      animationTimer = null;
    }
    setRunningState(false);
  }

  function startOptimization(isLive) {
    stopAnimation();
    const { tripConfig, gaConfig, seed } = readConfigs();
    currentTripConfig = tripConfig;

    const { distMatrix, timeMatrix } = buildMatrices(pois, tripConfig.speed_kmh);
    currentGreedy = runGreedyBaseline(pois, distMatrix, timeMatrix, tripConfig);
    renderGreedyRoutesOnMap(currentGreedy);

    const session = createGASession(pois, distMatrix, timeMatrix, tripConfig, gaConfig, seed);

    if (!isLive) {
      const finalState = session.runAll();
      currentBestGA = finalState.bestOverallResult;
      genBadge.textContent = `Generasi: ${finalState.generation} / ${finalState.totalGenerations}`;
      runtimeInfo.textContent = `Runtime: ${(finalState.elapsedMs / 1000).toFixed(3)}s`;
      updateChart(finalState.bestFitnessHistory, finalState.avgFitnessHistory, currentGreedy.fitness);
      renderGARoutesOnMap(currentBestGA);
      updateMetricCards(currentBestGA, currentGreedy, tripConfig);
      renderItineraryTable(currentBestGA, tripConfig);
      return;
    }

    setRunningState(true);
    const stepDelayMs = gaConfig.generations > 180 ? 18 : 28;

    function tick() {
      const state = session.step();
      if (!state) {
        stopAnimation();
        return;
      }

      genBadge.textContent = `Generasi: ${state.generation} / ${state.totalGenerations}`;
      runtimeInfo.textContent = `Runtime: ${(state.elapsedMs / 1000).toFixed(2)}s`;
      updateChart(state.bestFitnessHistory, state.avgFitnessHistory, currentGreedy.fitness);

      if (state.improved || state.generation === 1 || state.generation === state.totalGenerations) {
        currentBestGA = state.bestOverallResult;
        renderGARoutesOnMap(currentBestGA);
        updateMetricCards(currentBestGA, currentGreedy, tripConfig);
        renderItineraryTable(currentBestGA, tripConfig);
      }

      if (!session.isDone()) {
        animationTimer = setTimeout(tick, stepDelayMs);
      } else {
        stopAnimation();
      }
    }

    tick();
  }

  function resetDashboard() {
    stopAnimation();
    elPop.value = DEFAULT_GA_CONFIG.population_size;
    elGen.value = DEFAULT_GA_CONFIG.generations;
    elCx.value = DEFAULT_GA_CONFIG.crossover_rate;
    elMut.value = DEFAULT_GA_CONFIG.mutation_rate;
    elDays.value = DEFAULT_TRIP_CONFIG.num_days;
    elBudget.value = DEFAULT_TRIP_CONFIG.b_max;
    elSeed.value = 48;
    elToggleGreedy.checked = false;
    updateSliderLabels();

    const { tripConfig } = readConfigs();
    currentTripConfig = tripConfig;
    const { distMatrix, timeMatrix } = buildMatrices(pois, tripConfig.speed_kmh);
    currentGreedy = runGreedyBaseline(pois, distMatrix, timeMatrix, tripConfig);
    currentBestGA = null;

    gaRouteLayer.clearLayers();
    greedyRouteLayer.clearLayers();
    genBadge.textContent = `Generasi: 0 / ${elGen.value}`;
    constraintBadge.textContent = "Constraints: Siap";
    constraintBadge.className = "badge badge-success";
    runtimeInfo.textContent = "Runtime: -";

    convergenceChart.data.labels = [];
    convergenceChart.data.datasets.forEach((ds) => (ds.data = []));
    convergenceChart.update();

    document.getElementById("gaFitness").textContent = "-";
    document.getElementById("gaRating").textContent = "-";
    document.getElementById("gaPois").textContent = "-";
    document.getElementById("gaTravel").textContent = "-";
    document.getElementById("gaCost").textContent = "-";
    document.getElementById("gaValidTag").textContent = "Valid: -";

    updateMetricCards(null, currentGreedy, tripConfig);
    renderItineraryTable(null, tripConfig);
  }

  // Event listeners
  [elPop, elGen, elCx, elMut, elDays, elBudget].forEach((el) =>
    el.addEventListener("input", updateSliderLabels)
  );
  elToggleGreedy.addEventListener("change", () => renderGreedyRoutesOnMap(currentGreedy));
  btnLive.addEventListener("click", () => startOptimization(true));
  btnInstant.addEventListener("click", () => startOptimization(false));
  btnReset.addEventListener("click", resetDashboard);

  // Initial render
  renderBaseMarkers();
  resetDashboard();
})();
