/**
 * Porting akurat logika TTDP Decoder, Greedy Baseline, dan Genetic Algorithm
 * dari src/models.py, src/decoder.py, src/ga.py, dan src/baseline.py.
 */
(function (root) {
  function parseHHMM(timeStr) {
    const [hours, minutes] = timeStr.trim().split(":").map(Number);
    return hours * 60 + minutes;
  }

  function minutesToTimeStr(minutes) {
    const totalMin = Math.round(minutes);
    const hrs = Math.floor(totalMin / 60);
    const mins = totalMin % 60;
    return `${String(hrs).padStart(2, "0")}:${String(mins).padStart(2, "0")}`;
  }

  function preparePois(rawPois) {
    return rawPois
      .slice()
      .sort((a, b) => a.id - b.id)
      .map((p) => ({
        ...p,
        open_min: parseHHMM(p.open_hour),
        close_min: parseHHMM(p.close_hour),
      }));
  }

  function haversineKm(lat1, lon1, lat2, lon2) {
    const earthRadiusKm = 6371.0;
    const toRad = (deg) => (deg * Math.PI) / 180.0;
    const phi1 = toRad(lat1);
    const phi2 = toRad(lat2);
    const dPhi = toRad(lat2 - lat1);
    const dLambda = toRad(lon2 - lon1);

    const a =
      Math.sin(dPhi / 2.0) ** 2 +
      Math.cos(phi1) * Math.cos(phi2) * Math.sin(dLambda / 2.0) ** 2;
    const c = 2.0 * Math.atan2(Math.sqrt(a), Math.sqrt(1.0 - a));
    return earthRadiusKm * c;
  }

  function buildMatrices(pois, speedKmh = 30.0) {
    const n = pois.length;
    const distMatrix = Array.from({ length: n }, () => new Float64Array(n));
    const timeMatrix = Array.from({ length: n }, () => new Float64Array(n));

    for (let i = 0; i < n; i++) {
      for (let j = i + 1; j < n; j++) {
        const dKm = haversineKm(pois[i].lat, pois[i].lon, pois[j].lat, pois[j].lon);
        const tMin = (dKm / speedKmh) * 60.0;
        distMatrix[i][j] = distMatrix[j][i] = dKm;
        timeMatrix[i][j] = timeMatrix[j][i] = tMin;
      }
    }
    return { distMatrix, timeMatrix };
  }

  function tryScheduleVisit(currId, currTime, poi, committedCost, distMatrix, timeMatrix, config) {
    const travelTo = timeMatrix[currId][poi.id];
    const distTo = distMatrix[currId][poi.id];
    const arrivalTime = currTime + travelTo;
    const waitTime = Math.max(0.0, poi.open_min - arrivalTime);
    const startVisit = arrivalTime + waitTime;
    const departureTime = startVisit + poi.duration_min;

    const travelBack = timeMatrix[poi.id][0];
    const distBack = distMatrix[poi.id][0];
    const returnHotelTime = departureTime + travelBack;

    const endMin = parseHHMM(config.end_time);
    if (departureTime > poi.close_min + 1e-9) return null;
    if (returnHotelTime > endMin + 1e-9) return null;

    const legTransport = distTo * config.transport_cost_per_km;
    const returnTransport = distBack * config.transport_cost_per_km;
    const projectedTotalCost =
      committedCost + legTransport + poi.ticket_cost + returnTransport;
    if (projectedTotalCost > config.b_max + 1e-9) return null;

    return {
      poi_id: poi.id,
      name: poi.name,
      arrival_min: arrivalTime,
      wait_min: waitTime,
      start_visit_min: startVisit,
      departure_min: departureTime,
      travel_time_min: travelTo,
      travel_distance_km: distTo,
      ticket_cost: poi.ticket_cost,
      transport_cost: legTransport,
    };
  }

  function decodeChromosome(chromosome, pois, distMatrix, timeMatrix, config) {
    const visited = new Set();
    const days = [];
    const visitedOrder = [];

    let committedCost = 0.0;
    let totalRating = 0.0;
    let totalTravelMin = 0.0;
    let totalDistanceKm = 0.0;
    const startMin = parseHHMM(config.start_time);

    for (let dayIdx = 1; dayIdx <= config.num_days; dayIdx++) {
      let currId = 0;
      let currTime = startMin;
      const dayRoute = {
        day: dayIdx,
        visits: [],
        return_travel_min: 0.0,
        return_distance_km: 0.0,
        return_transport_cost: 0.0,
        end_at_hotel_min: startMin,
        day_rating: 0.0,
        day_travel_min: 0.0,
        day_distance_km: 0.0,
        day_cost: 0.0,
      };

      for (let idx = 0; idx < chromosome.length; idx++) {
        const poiId = chromosome[idx];
        if (poiId === 0 || visited.has(poiId)) continue;

        const poi = pois[poiId];
        const visit = tryScheduleVisit(
          currId,
          currTime,
          poi,
          committedCost,
          distMatrix,
          timeMatrix,
          config
        );
        if (!visit) continue;

        visited.add(poiId);
        visitedOrder.push(poiId);
        committedCost += visit.transport_cost + visit.ticket_cost;

        dayRoute.visits.push(visit);
        dayRoute.day_rating += poi.rating;
        dayRoute.day_travel_min += visit.travel_time_min;
        dayRoute.day_distance_km += visit.travel_distance_km;
        dayRoute.day_cost += visit.transport_cost + visit.ticket_cost;

        currId = poiId;
        currTime = visit.departure_min;
      }

      if (currId !== 0) {
        const retTime = timeMatrix[currId][0];
        const retDist = distMatrix[currId][0];
        const retCost = retDist * config.transport_cost_per_km;

        committedCost += retCost;
        dayRoute.return_travel_min = retTime;
        dayRoute.return_distance_km = retDist;
        dayRoute.return_transport_cost = retCost;
        dayRoute.end_at_hotel_min = currTime + retTime;
        dayRoute.day_travel_min += retTime;
        dayRoute.day_distance_km += retDist;
        dayRoute.day_cost += retCost;
      }

      totalRating += dayRoute.day_rating;
      totalTravelMin += dayRoute.day_travel_min;
      totalDistanceKm += dayRoute.day_distance_km;
      days.push(dayRoute);
    }

    const fitness = totalRating - config.travel_weight * totalTravelMin;
    return {
      days,
      visited_ids: visitedOrder,
      total_rating: totalRating,
      total_travel_minutes: totalTravelMin,
      total_distance_km: totalDistanceKm,
      total_cost: committedCost,
      fitness,
    };
  }

  function runGreedyBaseline(pois, distMatrix, timeMatrix, config) {
    const visited = new Set();
    const days = [];
    const visitedOrder = [];

    let committedCost = 0.0;
    let totalRating = 0.0;
    let totalTravelMin = 0.0;
    let totalDistanceKm = 0.0;

    const startMin = parseHHMM(config.start_time);
    const candidateIds = pois.filter((p) => p.id !== 0).map((p) => p.id);

    for (let dayIdx = 1; dayIdx <= config.num_days; dayIdx++) {
      let currId = 0;
      let currTime = startMin;
      const dayRoute = {
        day: dayIdx,
        visits: [],
        return_travel_min: 0.0,
        return_distance_km: 0.0,
        return_transport_cost: 0.0,
        end_at_hotel_min: startMin,
        day_rating: 0.0,
        day_travel_min: 0.0,
        day_distance_km: 0.0,
        day_cost: 0.0,
      };

      while (true) {
        let bestVisit = null;
        let bestScore = -1.0;

        for (let i = 0; i < candidateIds.length; i++) {
          const poiId = candidateIds[i];
          if (visited.has(poiId)) continue;

          const poi = pois[poiId];
          const visit = tryScheduleVisit(
            currId,
            currTime,
            poi,
            committedCost,
            distMatrix,
            timeMatrix,
            config
          );
          if (!visit) continue;

          const ratio = poi.rating / Math.max(visit.travel_distance_km, 1e-6);
          if (ratio > bestScore) {
            bestScore = ratio;
            bestVisit = visit;
          }
        }

        if (!bestVisit) break;

        const poi = pois[bestVisit.poi_id];
        visited.add(bestVisit.poi_id);
        visitedOrder.push(bestVisit.poi_id);
        committedCost += bestVisit.transport_cost + bestVisit.ticket_cost;

        dayRoute.visits.push(bestVisit);
        dayRoute.day_rating += poi.rating;
        dayRoute.day_travel_min += bestVisit.travel_time_min;
        dayRoute.day_distance_km += bestVisit.travel_distance_km;
        dayRoute.day_cost += bestVisit.transport_cost + bestVisit.ticket_cost;

        currId = bestVisit.poi_id;
        currTime = bestVisit.departure_min;
      }

      if (currId !== 0) {
        const retTime = timeMatrix[currId][0];
        const retDist = distMatrix[currId][0];
        const retCost = retDist * config.transport_cost_per_km;

        committedCost += retCost;
        dayRoute.return_travel_min = retTime;
        dayRoute.return_distance_km = retDist;
        dayRoute.return_transport_cost = retCost;
        dayRoute.end_at_hotel_min = currTime + retTime;
        dayRoute.day_travel_min += retTime;
        dayRoute.day_distance_km += retDist;
        dayRoute.day_cost += retCost;
      }

      totalRating += dayRoute.day_rating;
      totalTravelMin += dayRoute.day_travel_min;
      totalDistanceKm += dayRoute.day_distance_km;
      days.push(dayRoute);
    }

    const fitness = totalRating - config.travel_weight * totalTravelMin;
    return {
      days,
      visited_ids: visitedOrder,
      total_rating: totalRating,
      total_travel_minutes: totalTravelMin,
      total_distance_km: totalDistanceKm,
      total_cost: committedCost,
      fitness,
    };
  }

  function verifyConstraints(result, pois, config) {
    const errors = [];
    const endMin = parseHHMM(config.end_time);

    if (new Set(result.visited_ids).size !== result.visited_ids.length) {
      errors.push("Duplicate POI visits detected.");
    }
    if (result.total_cost > config.b_max + 1e-6) {
      errors.push(`Budget exceeded: ${result.total_cost.toFixed(2)} > ${config.b_max}`);
    }

    for (const dayRoute of result.days) {
      for (const visit of dayRoute.visits) {
        const poi = pois[visit.poi_id];
        if (visit.start_visit_min < poi.open_min - 1e-6) {
          errors.push(`Day ${dayRoute.day} ${poi.name}: started before open_hour.`);
        }
        if (visit.departure_min > poi.close_min + 1e-6) {
          errors.push(`Day ${dayRoute.day} ${poi.name}: departed after close_hour.`);
        }
      }
      if (dayRoute.visits.length > 0 && dayRoute.end_at_hotel_min > endMin + 1e-6) {
        errors.push(`Day ${dayRoute.day}: returned after ${config.end_time}.`);
      }
    }
    return { valid: errors.length === 0, errors };
  }

  function createRng(seed) {
    let state = seed >>> 0;
    return function nextRandom() {
      state = (state + 0x6d2b79f5) | 0;
      let t = Math.imul(state ^ (state >>> 15), 1 | state);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function shuffleArray(arr, rng) {
    const copy = arr.slice();
    for (let i = copy.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    return copy;
  }

  function sampleIndices(length, k, rng) {
    const picked = [];
    const used = new Set();
    while (picked.length < k && picked.length < length) {
      const idx = Math.floor(rng() * length);
      if (!used.has(idx)) {
        used.add(idx);
        picked.push(idx);
      }
    }
    return picked;
  }

  function tournamentSelect(population, fitnesses, tournamentSize, rng) {
    const candidates = sampleIndices(population.length, tournamentSize, rng);
    let bestIdx = candidates[0];
    for (let i = 1; i < candidates.length; i++) {
      if (fitnesses[candidates[i]] > fitnesses[bestIdx]) {
        bestIdx = candidates[i];
      }
    }
    return population[bestIdx].slice();
  }

  function orderCrossover(parent1, parent2, rng) {
    const size = parent1.length;
    if (size < 2) return [parent1.slice(), parent2.slice()];

    const [a, b] = sampleIndices(size, 2, rng);
    const cut1 = Math.min(a, b);
    const cut2 = Math.max(a, b);

    function buildChild(pA, pB) {
      const child = new Array(size).fill(-1);
      const inSlice = new Set();
      for (let i = cut1; i <= cut2; i++) {
        child[i] = pA[i];
        inSlice.add(pA[i]);
      }
      const remaining = pB.filter((gene) => !inSlice.has(gene));
      let fillIdx = 0;
      for (let i = 0; i < size; i++) {
        if (child[i] === -1) {
          child[i] = remaining[fillIdx++];
        }
      }
      return child;
    }

    return [buildChild(parent1, parent2), buildChild(parent2, parent1)];
  }

  function mutate(chromosome, mutationRate, rng) {
    if (rng() >= mutationRate || chromosome.length < 2) return chromosome;
    const mutated = chromosome.slice();
    const [a, b] = sampleIndices(mutated.length, 2, rng);
    const i = Math.min(a, b);
    const j = Math.max(a, b);

    if (rng() < 0.5) {
      // Swap mutation
      [mutated[i], mutated[j]] = [mutated[j], mutated[i]];
    } else {
      // Inversion mutation
      const sub = mutated.slice(i, j + 1).reverse();
      mutated.splice(i, j - i + 1, ...sub);
    }
    return mutated;
  }

  function createGASession(pois, distMatrix, timeMatrix, tripConfig, gaConfig, seed = 48) {
    const rng = createRng(seed);
    const poiIds = pois.filter((p) => p.id !== 0).map((p) => p.id);

    let population = [];
    for (let i = 0; i < gaConfig.population_size; i++) {
      population.push(shuffleArray(poiIds, rng));
    }

    let currentGen = 0;
    const bestFitnessHistory = [];
    const avgFitnessHistory = [];
    let bestOverallChrom = null;
    let bestOverallResult = null;
    const startTime = performance.now();

    function step() {
      if (currentGen >= gaConfig.generations) return null;

      const decoded = population.map((chrom) =>
        decodeChromosome(chrom, pois, distMatrix, timeMatrix, tripConfig)
      );
      const fitnesses = decoded.map((d) => d.fitness);

      let genBestIdx = 0;
      let sumFit = 0;
      for (let i = 0; i < fitnesses.length; i++) {
        sumFit += fitnesses[i];
        if (fitnesses[i] > fitnesses[genBestIdx]) {
          genBestIdx = i;
        }
      }

      const genBestFitness = fitnesses[genBestIdx];
      const genAvgFitness = sumFit / fitnesses.length;
      bestFitnessHistory.push(genBestFitness);
      avgFitnessHistory.push(genAvgFitness);

      let improved = false;
      if (!bestOverallResult || genBestFitness > bestOverallResult.fitness) {
        bestOverallResult = decoded[genBestIdx];
        bestOverallChrom = population[genBestIdx].slice();
        improved = true;
      }

      // Elitism
      const sortedIndices = population
        .map((_, idx) => idx)
        .sort((a, b) => fitnesses[b] - fitnesses[a]);
      const nextPopulation = sortedIndices
        .slice(0, gaConfig.elitism_count)
        .map((idx) => population[idx].slice());

      // Offspring
      while (nextPopulation.length < gaConfig.population_size) {
        const p1 = tournamentSelect(population, fitnesses, gaConfig.tournament_size, rng);
        const p2 = tournamentSelect(population, fitnesses, gaConfig.tournament_size, rng);

        let c1, c2;
        if (rng() < gaConfig.crossover_rate) {
          [c1, c2] = orderCrossover(p1, p2, rng);
        } else {
          c1 = p1.slice();
          c2 = p2.slice();
        }

        nextPopulation.push(mutate(c1, gaConfig.mutation_rate, rng));
        if (nextPopulation.length < gaConfig.population_size) {
          nextPopulation.push(mutate(c2, gaConfig.mutation_rate, rng));
        }
      }

      population = nextPopulation;
      currentGen += 1;

      return {
        generation: currentGen,
        totalGenerations: gaConfig.generations,
        genBestFitness,
        genAvgFitness,
        bestOverallResult,
        bestOverallChrom,
        bestFitnessHistory,
        avgFitnessHistory,
        improved,
        elapsedMs: performance.now() - startTime,
      };
    }

    function runAll() {
      let last = null;
      while (currentGen < gaConfig.generations) {
        last = step();
      }
      return last;
    }

    return {
      step,
      runAll,
      isDone: () => currentGen >= gaConfig.generations,
    };
  }

  const exported = {
    parseHHMM,
    minutesToTimeStr,
    preparePois,
    haversineKm,
    buildMatrices,
    tryScheduleVisit,
    decodeChromosome,
    runGreedyBaseline,
    verifyConstraints,
    createGASession,
  };

  if (typeof module !== "undefined" && module.exports) {
    module.exports = exported;
  } else {
    root.TTDPEngine = exported;
  }
})(typeof window !== "undefined" ? window : globalThis);
