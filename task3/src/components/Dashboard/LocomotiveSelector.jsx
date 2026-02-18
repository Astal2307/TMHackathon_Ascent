import React from 'react';
import './LocomotiveSelector.css';

const LocomotiveSelector = ({ locomotives, selectedLocomotive, onSelect, wearData }) => {
  const getWearClass = (locomotiveName) => {
    const wear = wearData?.find(w => w.locomotive === locomotiveName);
    return wear?.wearClass || 'unknown';
  };

  return (
    <div className="locomotive-selector">
      <label>Выберите локомотив для анализа:</label>
      <div className="locomotive-grid">
        <button
          className={`locomotive-btn all ${!selectedLocomotive ? 'active' : ''}`}
          onClick={() => onSelect(null)}
        >
          <span className="loco-icon">📊</span>
          <span>Все локомотивы</span>
        </button>
        
        {locomotives.map(loco => {
          const wearClass = getWearClass(loco.locomotive);
          const isSelected = selectedLocomotive?.locomotive === loco.locomotive;
          
          return (
            <button
              key={loco.locomotive}
              className={`locomotive-btn ${isSelected ? 'active' : ''} wear-${wearClass}`}
              onClick={() => onSelect(loco)}
              title={`${loco.locomotive} | Рейсов: ${loco.totalTrips}`}
            >
              <span className="loco-icon">🚂</span>
              <span className="loco-name">{loco.model}</span>
              <span className="loco-number">№{loco.number}</span>
              <span className={`wear-indicator ${wearClass}`} />
            </button>
          );
        })}
      </div>
    </div>
  );
};

export default LocomotiveSelector;