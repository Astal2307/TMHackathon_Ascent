import React from 'react';

const SimpleMap = ({ branches, stationCoordinates, stationStatistics, depoStation }) => {
  // Фильтруем станции с координатами
  const validStations = Object.entries(stationCoordinates || {})
    .filter(([id, coords]) => coords && coords.lat && coords.lng && !isNaN(coords.lat));

  if (validStations.length === 0) {
    return <div style={{ padding: '40px', textAlign: 'center' }}>Нет станций с координатами</div>;
  }

  // Находим границы
  const lats = validStations.map(([, c]) => c.lat);
  const lngs = validStations.map(([, c]) => c.lng);
  const bounds = {
    minLat: Math.min(...lats),
    maxLat: Math.max(...lats),
    minLng: Math.min(...lngs),
    maxLng: Math.max(...lngs)
  };

  const width = 800;
  const height = 500;

  // Преобразование координат
  const project = (lat, lng) => {
    const x = ((lng - bounds.minLng) / (bounds.maxLng - bounds.minLng)) * width;
    const y = height - ((lat - bounds.minLat) / (bounds.maxLat - bounds.minLat)) * height;
    return { x, y };
  };

  return (
    <div style={{ background: 'white', padding: '20px', borderRadius: '8px', overflow: 'auto' }}>
      <svg width={width} height={height} style={{ border: '1px solid #ddd' }}>
        <rect width={width} height={height} fill="#f0f0f0" />
        
        {/* Отрисовка станций */}
        {stationStatistics?.slice(0, 50).map(({ station, visitCount }) => {
          const coords = stationCoordinates[station];
          if (!coords || !coords.lat || !coords.lng) return null;
          
          const { x, y } = project(coords.lat, coords.lng);
          const isDepo = station === depoStation;
          const radius = Math.min(10, Math.max(3, visitCount / 1000));
          
          return (
            <g key={station}>
              <circle
                cx={x}
                cy={y}
                r={isDepo ? 10 : radius}
                fill={isDepo ? '#e74c3c' : '#3498db'}
                opacity={0.8}
              />
              {isDepo && (
                <text x={x} y={y - 15} textAnchor="middle" fontSize="12" fill="#e74c3c">
                  ДЕПО
                </text>
              )}
            </g>
          );
        })}

        {/* Легенда */}
        <g transform="translate(20, 20)">
          <rect width="150" height="60" fill="white" stroke="#ddd" opacity="0.9" />
          <circle cx="35" cy="25" r="6" fill="#e74c3c" />
          <text x="50" y="29" fontSize="12">Депо</text>
          <circle cx="35" cy="45" r="4" fill="#3498db" />
          <text x="50" y="49" fontSize="12">Станция</text>
        </g>
      </svg>
    </div>
  );
};

export default SimpleMap;