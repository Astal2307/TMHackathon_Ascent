import React from 'react';
import './BranchAnalysis.css';

const BranchAnalysis = ({ branches, terminalStations, stationCoordinates }) => {
  if (!branches || !terminalStations) return null;

  const getStationName = (id) => stationCoordinates[id]?.name || id;

  return (
    <div className="branch-analysis">
      <div className="analysis-card">
        <h4>🚉 Конечные станции веток</h4>
        <div className="terminal-grid">
          {terminalStations.slice(0, 6).map((terminal, index) => (
            <div key={terminal.station} className="terminal-item">
              <div className="terminal-rank">{index + 1}</div>
              <div className="terminal-info">
                <div className="terminal-name">{getStationName(terminal.station)}</div>
                <div className="terminal-stats">
                  {terminal.turnAroundCount} разворотов ({(terminal.frequency * 100).toFixed(0)}%)
                </div>
              </div>
              <div className="terminal-bar">
                <div 
                  className="terminal-bar-fill"
                  style={{ width: `${Math.min(100, terminal.frequency * 300)}%` }}
                />
              </div>
            </div>
          ))}
        </div>
      </div>

      <div className="analysis-card">
        <h4>🌿 Маршруты веток</h4>
        <div className="branches-list">
          {Object.entries(branches).slice(0, 5).map(([terminalStation, branch], index) => (
            <div key={terminalStation} className="branch-card">
              <div className="branch-header">
                <span 
                  className="branch-indicator" 
                  style={{ 
                    background: ['#3498db', '#e74c3c', '#2ecc71', '#9b59b6', '#f39c12'][index % 5] 
                  }}
                />
                <span className="branch-title">→ {getStationName(terminalStation)}</span>
                <span className="branch-stations-count">{branch.path.length} ст.</span>
              </div>
              
              <div className="branch-route">
                {branch.path.slice(0, 6).map((station, i) => (
                  <React.Fragment key={station}>
                    <span className="route-station" title={getStationName(station)}>
                      {getStationName(station).substring(0, 12)}
                    </span>
                    {i < Math.min(5, branch.path.length - 1) && <span className="route-arrow">→</span>}
                  </React.Fragment>
                ))}
                {branch.path.length > 6 && <span className="route-more">+{branch.path.length - 6}</span>}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};

export default BranchAnalysis;