/**
 * Dataset destinasi wisata Kota Semarang (1 Depot Hotel + 18 POI)
 * Dikonversi persis dari data/poi_semarang.csv.
 */
(function (root) {
  const POI_SEMARANG = [
    { id: 0, name: "Hotel Simpang Lima (Depot)", lat: -6.9904, lon: 110.4229, rating: 0.0, duration_min: 0, open_hour: "00:00", close_hour: "23:59", ticket_cost: 0 },
    { id: 1, name: "Lawang Sewu", lat: -6.9839, lon: 110.4105, rating: 4.7, duration_min: 90, open_hour: "08:00", close_hour: "17:00", ticket_cost: 20000 },
    { id: 2, name: "Kota Lama Semarang", lat: -6.9682, lon: 110.4278, rating: 4.8, duration_min: 120, open_hour: "00:00", close_hour: "23:59", ticket_cost: 0 },
    { id: 3, name: "Klenteng Sam Poo Kong", lat: -6.9960, lon: 110.3982, rating: 4.6, duration_min: 90, open_hour: "08:00", close_hour: "20:00", ticket_cost: 25000 },
    { id: 4, name: "Masjid Agung Jawa Tengah", lat: -6.9836, lon: 110.4452, rating: 4.8, duration_min: 75, open_hour: "05:00", close_hour: "21:00", ticket_cost: 10000 },
    { id: 5, name: "Museum Ronggowarsito", lat: -6.9844, lon: 110.3827, rating: 4.4, duration_min: 90, open_hour: "08:00", close_hour: "15:30", ticket_cost: 5000 },
    { id: 6, name: "Pura Agung Giri Natha", lat: -7.0017, lon: 110.4167, rating: 4.6, duration_min: 60, open_hour: "07:00", close_hour: "17:00", ticket_cost: 10000 },
    { id: 7, name: "Pagoda Avalokitesvara", lat: -7.0819, lon: 110.4095, rating: 4.6, duration_min: 60, open_hour: "07:00", close_hour: "17:00", ticket_cost: 10000 },
    { id: 8, name: "Kampung Pelangi", lat: -6.9885, lon: 110.4083, rating: 4.3, duration_min: 60, open_hour: "07:00", close_hour: "18:00", ticket_cost: 5000 },
    { id: 9, name: "Brown Canyon Semarang", lat: -7.0573, lon: 110.4864, rating: 4.2, duration_min: 60, open_hour: "06:00", close_hour: "18:00", ticket_cost: 5000 },
    { id: 10, name: "Pantai Marina", lat: -6.9488, lon: 110.3894, rating: 4.2, duration_min: 75, open_hour: "06:00", close_hour: "18:00", ticket_cost: 10000 },
    { id: 11, name: "Grand Maerakaca", lat: -6.9609, lon: 110.3863, rating: 4.4, duration_min: 105, open_hour: "07:00", close_hour: "18:00", ticket_cost: 20000 },
    { id: 12, name: "Simpang Lima Park", lat: -6.9901, lon: 110.4229, rating: 4.5, duration_min: 45, open_hour: "00:00", close_hour: "23:59", ticket_cost: 0 },
    { id: 13, name: "Tugu Muda Semarang", lat: -6.9843, lon: 110.4092, rating: 4.6, duration_min: 30, open_hour: "00:00", close_hour: "23:59", ticket_cost: 0 },
    { id: 14, name: "Gereja Blenduk", lat: -6.9682, lon: 110.4274, rating: 4.7, duration_min: 45, open_hour: "08:00", close_hour: "16:00", ticket_cost: 10000 },
    { id: 15, name: "Goa Kreo & Waduk Jatibarang", lat: -7.0372, lon: 110.3474, rating: 4.5, duration_min: 120, open_hour: "08:00", close_hour: "17:00", ticket_cost: 15000 },
    { id: 16, name: "Semarang Contemporary Art Gallery", lat: -6.9687, lon: 110.4285, rating: 4.6, duration_min: 60, open_hour: "10:00", close_hour: "16:30", ticket_cost: 20000 },
    { id: 17, name: "Saloka Theme Park", lat: -7.2797, lon: 110.4593, rating: 4.7, duration_min: 180, open_hour: "10:00", close_hour: "18:00", ticket_cost: 120000 },
    { id: 18, name: "Dusun Semilir", lat: -7.2244, lon: 110.4314, rating: 4.5, duration_min: 150, open_hour: "09:00", close_hour: "17:00", ticket_cost: 40000 },
  ];

  const DEFAULT_TRIP_CONFIG = {
    num_days: 2,
    start_time: "08:00",
    end_time: "18:00",
    b_max: 350000,
    transport_cost_per_km: 3000,
    speed_kmh: 30.0,
    travel_weight: 0.001,
  };

  const DEFAULT_GA_CONFIG = {
    population_size: 80,
    generations: 150,
    crossover_rate: 0.85,
    mutation_rate: 0.25,
    tournament_size: 3,
    elitism_count: 2,
  };

  const exported = {
    POI_SEMARANG,
    DEFAULT_TRIP_CONFIG,
    DEFAULT_GA_CONFIG,
  };

  if (typeof module !== "undefined" && module.exports) {
    module.exports = exported;
  } else {
    root.TTDPData = exported;
  }
})(typeof window !== "undefined" ? window : globalThis);
