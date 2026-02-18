export class RouteAnalyzer {
  constructor(visitData) {
    this.visitData = visitData;
  }

  parseVisits() {
    const locomotiveVisits = new Map();

    this.visitData.forEach(visit => {
      const key = `${visit.model}_${visit.locomotiveNumber}`;
      if (!locomotiveVisits.has(key)) {
        locomotiveVisits.set(key, {
          model: visit.model,
          number: visit.locomotiveNumber,
          depoStation: visit.depoStation,
          visits: []
        });
      }
      locomotiveVisits.get(key).visits.push({
        station: visit.stationNumber,
        timestamp: new Date(visit.visitTime),
        depo: visit.depoStation
      });
    });

    locomotiveVisits.forEach(loco => {
      loco.visits.sort((a, b) => a.timestamp - b.timestamp);
    });

    return locomotiveVisits;
  }

  splitIntoTrips(locomotiveData) {
    const trips = [];
    let currentTrip = [];
    const depoStation = locomotiveData.depoStation;

    locomotiveData.visits.forEach((visit) => {
      if (visit.station === depoStation && currentTrip.length > 0) {
        trips.push({
          stations: [...currentTrip],
          startTime: currentTrip[0].timestamp,
          endTime: visit.timestamp
        });
        currentTrip = [];
      } else if (visit.station !== depoStation) {
        currentTrip.push(visit);
      }
    });

    if (currentTrip.length > 0) {
      trips.push({ stations: [...currentTrip] });
    }

    return trips;
  }

  findTerminalStations(depoStation, allTrips) {
    const stationCounts = new Map();

    allTrips.forEach(trip => {
      const stations = trip.stations.map(v => v.station);
      if (stations.length > 0) {
        const lastStation = stations[stations.length - 1];
        stationCounts.set(lastStation, (stationCounts.get(lastStation) || 0) + 1);
      }
    });

    const terminalStations = [];
    stationCounts.forEach((count, station) => {
      if (count >= 3) {
        terminalStations.push({ 
          station, 
          turnAroundCount: count, 
          frequency: count / Math.max(allTrips.length, 1) 
        });
      }
    });

    return terminalStations.sort((a, b) => b.turnAroundCount - a.turnAroundCount).slice(0, 10);
  }

  buildBranchGraph(depoStation, terminalStations, allTrips) {
    const branches = new Map();

    terminalStations.forEach(terminal => {
      const pathSet = new Set();
      
      allTrips.forEach(trip => {
        const stations = trip.stations.map(v => v.station);
        if (stations.includes(terminal.station)) {
          const index = stations.indexOf(terminal.station);
          stations.slice(0, index + 1).forEach(s => pathSet.add(s));
        }
      });

      if (pathSet.size > 0) {
        branches.set(terminal.station, {
          terminalStation: terminal.station,
          path: Array.from(pathSet),
          turnAroundCount: terminal.turnAroundCount
        });
      }
    });

    return branches;
  }

  analyzeDepo(depoStation) {
    const locomotiveVisits = this.parseVisits();
    
    const depoLocomotives = new Map();
    locomotiveVisits.forEach((loco, key) => {
      if (loco.depoStation === depoStation) {
        depoLocomotives.set(key, loco);
      }
    });

    const allTrips = [];
    depoLocomotives.forEach(loco => {
      allTrips.push(...this.splitIntoTrips(loco));
    });

    const terminalStations = this.findTerminalStations(depoStation, allTrips);
    const branches = this.buildBranchGraph(depoStation, terminalStations, allTrips);

    const locomotiveAnalysis = [];
    depoLocomotives.forEach(loco => {
      const trips = this.splitIntoTrips(loco);
      locomotiveAnalysis.push({
        locomotive: `${loco.model}_${loco.number}`,
        model: loco.model,
        number: loco.number,
        totalTrips: trips.length,
        branchVisits: {}
      });
    });

    return {
      depoStation,
      terminalStations,
      branches: Object.fromEntries(branches),
      locomotiveAnalysis,
      totalLocomotives: depoLocomotives.size,
      totalTrips: allTrips.length
    };
  }

  getStationStatistics(depoStation) {
    const stationCounts = new Map();
    
    this.visitData.forEach(visit => {
      if (visit.depoStation === depoStation) {
        stationCounts.set(visit.stationNumber, (stationCounts.get(visit.stationNumber) || 0) + 1);
      }
    });

    return Array.from(stationCounts.entries())
      .map(([station, count]) => ({ station, visitCount: count }))
      .sort((a, b) => b.visitCount - a.visitCount);
  }
}