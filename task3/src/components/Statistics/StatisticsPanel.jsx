import React from 'react';
import './StatisticsPanel.css';

const StatisticsPanel = ({ 
  analysisResult, 
  selectedLocomotive, 
  selectedLocomotiveWear,
  stationCoordinates 
}) => {
  if (!analysisResult) return null;

  const getStationName = (id) => stationCoordinates[id]?.name || id;

  return (
    <div className="statistics-panel">
      <div className="stats-card">
        <h3>📈 Статистика депо</h3>
        <div className="stats-grid">
          <div className="stat-item blue">
            <span className="stat-value">{analysisResult.totalLocomotives}</span>
            <span className="stat-label">Локомотивов</span>
          </div>
          <div className="stat-item purple">
            <span className="stat-value">{analysisResult.totalTrips}</span>
            <span className="stat-label">Рейсов</span>
          </div>
          <div className="stat-item green">
            <span className="stat-value">{Object.keys(analysisResult.branches || {}).length}</span>
            <span className="stat-label">Веток</span>
          </div>
          <div className="stat-item orange">
            <span className="stat-value">{analysisResult.terminalStations?.length || 0}</span>
            <span className="stat-label">Конечных</span>
          </div>
        </div>
      </div>

      {selectedLocomotive && (
        <div className="stats-card locomotive-card">
          <h3>🚂 {selectedLocomotive.locomotive}</h3>
          
          <div className="locomotive-info">
            <div className="info-row">
              <span>Модель:</span>
              <strong>{selectedLocomotive.model}</strong>
            </div>
            <div className="info-row">
              <span>Номер:</span>
              <strong>{selectedLocomotive.number}</strong>
            </div>
            <div className="info-row">
              <span>Всего рейсов:</span>
              <strong>{selectedLocomotive.totalTrips}</strong>
            </div>
            
            {selectedLocomotive.mostPopularBranch && (
              <div className="info-row highlight">
                <span>Популярная ветка:</span>
                <strong>{getStationName(selectedLocomotive.mostPopularBranch.terminalStation)}</strong>
              </div>
            )}

            {selectedLocomotiveWear && (
              <div className="wear-section">
                <div className="info-row">
                  <span>Уровень износа:</span>
                  <span className={`wear-badge ${selectedLocomotiveWear.wearClass}`}>
                    {selectedLocomotiveWear.wearLevel.toFixed(3)}
                  </span>
                </div>
                <div className="wear-bar-container">
                  <div 
                    className={`wear-bar-fill ${selectedLocomotiveWear.wearClass}`}
                    style={{ width: `${Math.min(100, selectedLocomotiveWear.wearLevel * 150)}%` }}
                  />
                </div>
              </div>
            )}
          </div>

          {Object.keys(selectedLocomotive.branchVisits || {}).length > 0 && (
            <div className="branch-visits">
              <h4>Поездки по веткам:</h4>
              {Object.entries(selectedLocomotive.branchVisits)
                .sort((a, b) => b[1] - a[1])
                .map(([branch, visits]) => (
                  <div key={branch} className="branch-item">
                    <span className="branch-name">{getStationName(branch)}</span>
                    <div className="branch-bar">
                      <div 
                        className="branch-bar-fill"
                        style={{ width: `${(visits / selectedLocomotive.totalTrips) * 100}%` }}
                      />
                    </div>
                    <span className="branch-count">{visits}</span>
                  </div>
                ))}
            </div>
          )}
        </div>
      )}

      <div className="stats-card">
        <h3>🏆 Топ станций</h3>
        <div className="top-stations">
          {analysisResult.stationStatistics?.slice(0, 8).map((station, index) => (
            <div key={station.station} className="station-item">
              <span className="station-rank">{index + 1}</span>
              <span className="station-name">{getStationName(station.station)}</span>
              <span className="station-count">{station.visitCount}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};

export default StatisticsPanel;