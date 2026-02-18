import React, { useMemo } from 'react';
import './WearCorrelation.css';

const WearCorrelation = ({ locomotiveAnalysis, wearData, branches, stationCoordinates }) => {
  const getStationName = (id) => stationCoordinates[id]?.name || id;

  const branchWearCorrelation = useMemo(() => {
    if (!locomotiveAnalysis || !wearData || !branches) return [];

    const branchStats = {};

    Object.keys(branches).forEach(terminalStation => {
      branchStats[terminalStation] = {
        terminalStation,
        totalLocomotives: 0,
        totalVisits: 0,
        totalWear: 0,
        highWearCount: 0
      };
    });

    locomotiveAnalysis.forEach(loco => {
      const wear = wearData.find(w => w.locomotive === loco.locomotive);
      if (!wear) return;

      Object.entries(loco.branchVisits || {}).forEach(([terminalStation, visits]) => {
        if (branchStats[terminalStation] && visits > 0) {
          branchStats[terminalStation].totalLocomotives++;
          branchStats[terminalStation].totalVisits += visits;
          branchStats[terminalStation].totalWear += wear.wearLevel;
          if (wear.wearClass === 'high') {
            branchStats[terminalStation].highWearCount++;
          }
        }
      });
    });

    return Object.values(branchStats)
      .filter(stat => stat.totalLocomotives > 0)
      .map(stat => ({
        ...stat,
        avgWear: stat.totalWear / stat.totalLocomotives,
        highWearPercent: (stat.highWearCount / stat.totalLocomotives) * 100
      }))
      .sort((a, b) => b.avgWear - a.avgWear);
  }, [locomotiveAnalysis, wearData, branches]);

  const highWearBranches = branchWearCorrelation.filter(b => b.avgWear > 0.35 || b.highWearPercent > 25);

  if (branchWearCorrelation.length === 0) {
    return (
      <div className="wear-correlation">
        <div className="no-data-message">
          <p>📊 Недостаточно данных для анализа корреляции</p>
        </div>
      </div>
    );
  }

  return (
    <div className="wear-correlation">
      <div className="correlation-card conclusions">
        <h4>📋 Выводы</h4>
        
        {highWearBranches.length > 0 ? (
          <>
            <div className="alert warning">
              ⚠️ Обнаружены ветки с повышенным износом колёс
            </div>
            
            <ul className="conclusions-list">
              {highWearBranches.map(branch => (
                <li key={branch.terminalStation}>
                  <strong>{getStationName(branch.terminalStation)}</strong>
                  <span className="conclusion-detail">
                    Средний износ: {branch.avgWear.toFixed(3)} | 
                    Высокий износ у {branch.highWearPercent.toFixed(0)}% локомотивов
                  </span>
                </li>
              ))}
            </ul>

            <div className="recommendations">
              <h5>Рекомендации:</h5>
              <ol>
                <li>Проверить состояние рельсов на выявленных участках</li>
                <li>Оценить профиль пути и наличие дефектов</li>
                <li>Увеличить частоту ТО локомотивов на этих маршрутах</li>
              </ol>
            </div>
          </>
        ) : (
          <div className="alert success">
            ✅ Критических отклонений в износе по веткам не обнаружено
          </div>
        )}
      </div>

      <div className="correlation-card">
        <h4>📊 Корреляция: Ветки ↔ Износ</h4>
        <div className="correlation-table-wrapper">
          <table className="correlation-table">
            <thead>
              <tr>
                <th>Ветка</th>
                <th>Лок.</th>
                <th>Рейсов</th>
                <th>Ср. износ</th>
                <th>Риск</th>
              </tr>
            </thead>
            <tbody>
              {branchWearCorrelation.slice(0, 8).map(branch => (
                <tr key={branch.terminalStation} className={branch.avgWear > 0.35 ? 'high-risk' : ''}>
                  <td className="branch-name-cell">{getStationName(branch.terminalStation)}</td>
                  <td>{branch.totalLocomotives}</td>
                  <td>{branch.totalVisits}</td>
                  <td>
                    <span className={`wear-value ${
                      branch.avgWear > 0.4 ? 'high' : branch.avgWear > 0.25 ? 'medium' : 'low'
                    }`}>
                      {branch.avgWear.toFixed(3)}
                    </span>
                  </td>
                  <td>
                    <span className={`risk-badge ${
                      branch.avgWear > 0.4 ? 'critical' : branch.avgWear > 0.3 ? 'high' : branch.avgWear > 0.2 ? 'medium' : 'low'
                    }`}>
                      {branch.avgWear > 0.4 ? '⚠️' : branch.avgWear > 0.3 ? '🔴' : branch.avgWear > 0.2 ? '🟡' : '🟢'}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};

export default WearCorrelation;