import React, { useState, useMemo } from 'react';
import './RailwayMap.css';

const RailwayMap = ({
  branches,
  stationCoordinates,
  stationStatistics,
  selectedLocomotive,
  depoStation
}) => {
  const [tooltip, setTooltip] = useState(null);
  const dimensions = { width: 900, height: 600 };

  // Фильтруем только станции с валидными координатами
  const validStations = useMemo(() => {
    return Object.entries(stationCoordinates || {}).filter(
      ([id, coords]) => coords && coords.lat !== null && coords.lng !== null && !isNaN(coords.lat) && !isNaN(coords.lng)
    );
  }, [stationCoordinates]);

  // Вычисляем границы карты на основе координат станций
  const bounds = useMemo(() => {
    if (validStations.length === 0) {
      return { minLat: 45, maxLat: 60, minLng: 30, maxLng: 120 };
    }
    const lats = validStations.map(([, c]) => c.lat);
    const lngs = validStations.map(([, c]) => c.lng);
    
    return {
      minLat: Math.min(...lats) - 1,
      maxLat: Math.max(...lats) + 1,
      minLng: Math.min(...lngs) - 1,
      maxLng: Math.max(...lngs) + 1
    };
  }, [validStations]);

  // Преобразование географических координат в координаты SVG
  const projectCoordinates = (lat, lng) => {
    const padding = 50;
    const x = padding + ((lng - bounds.minLng) / (bounds.maxLng - bounds.minLng)) * (dimensions.width - padding * 2);
    const y = padding + ((bounds.maxLat - lat) / (bounds.maxLat - bounds.minLat)) * (dimensions.height - padding * 2);
    return { x, y };
  };

  // Получаем максимальное количество посещений для масштабирования размера станций
  const maxVisits = Math.max(...(stationStatistics?.map(s => s.visitCount) || [1]));

  // Цвета для веток
  const branchColors = ['#3498db', '#e74c3c', '#2ecc71', '#9b59b6', '#f39c12', '#1abc9c', '#e67e22', '#34495e'];

  // Проверка, посещена ли ветка выбранным локомотивом
  const isBranchVisitedBySelected = (terminalStation) => {
    if (!selectedLocomotive) return false;
    return selectedLocomotive.branchVisits?.[terminalStation] > 0;
  };

  // Проверка, является ли ветка самой популярной для выбранного локомотива
  const isMostPopularBranch = (terminalStation) => {
    if (!selectedLocomotive) return false;
    return selectedLocomotive.mostPopularBranch?.terminalStation === terminalStation;
  };

  const handleStationHover = (station, event) => {
    const stats = stationStatistics?.find(s => s.station === station);
    const coords = stationCoordinates[station];
    
    setTooltip({
      x: event.clientX,
      y: event.clientY,
      content: {
        name: coords?.name || station,
        id: station,
        visits: stats?.visitCount || 0,
        isDepo: station === depoStation
      }
    });
  };

  if (validStations.length === 0) {
    return (
      <div className="railway-map-container">
        <div className="no-data">
          <p>⚠️ Нет станций с координатами для отображения</p>
        </div>
      </div>
    );
  }

  return (
    <div className="railway-map-container">
      <svg width={dimensions.width} height={dimensions.height} className="railway-map">
        <defs>
          <linearGradient id="bgGradient" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" style={{ stopColor: '#f0f4f8', stopOpacity: 1 }} />
            <stop offset="100%" style={{ stopColor: '#d9e2ec', stopOpacity: 1 }} />
          </linearGradient>
          
          <filter id="shadow">
            <feDropShadow dx="1" dy="1" stdDeviation="2" floodOpacity="0.3"/>
          </filter>
        </defs>
        
        {/* Фон */}
        <rect width="100%" height="100%" fill="url(#bgGradient)" />
        
        {/* Сетка */}
        <g className="grid" opacity="0.1">
          {[...Array(10)].map((_, i) => (
            <React.Fragment key={i}>
              <line 
                x1={0} 
                y1={dimensions.height * (i + 1) / 11} 
                x2={dimensions.width} 
                y2={dimensions.height * (i + 1) / 11} 
                stroke="#333" 
                strokeWidth="1"
              />
              <line 
                x1={dimensions.width * (i + 1) / 11} 
                y1={0} 
                x2={dimensions.width * (i + 1) / 11} 
                y2={dimensions.height} 
                stroke="#333" 
                strokeWidth="1"
              />
            </React.Fragment>
          ))}
        </g>
        
        {/* Отрисовка веток */}
        {branches && Object.entries(branches).map(([terminalStation, branch], index) => {
          const isPopular = isMostPopularBranch(terminalStation);
          const isVisited = isBranchVisitedBySelected(terminalStation);
          const color = branchColors[index % branchColors.length];
          
          // Получаем координаты для всех станций ветки
          const pathPoints = branch.path
            .map(stationId => {
              const coords = stationCoordinates[stationId];
              if (!coords || coords.lat === null || coords.lng === null) return null;
              return projectCoordinates(coords.lat, coords.lng);
            })
            .filter(Boolean);

          if (pathPoints.length < 2) return null;

          // Создаем путь SVG
          const pathD = pathPoints.reduce((acc, point, i) => {
            if (i === 0) return `M ${point.x} ${point.y}`;
            return acc + ` L ${point.x} ${point.y}`;
          }, '');

          return (
            <g key={terminalStation} className="branch-group">
              {/* Тень для выделенной ветки */}
              {isPopular && (
                <path
                  d={pathD}
                  stroke="rgba(255, 107, 107, 0.3)"
                  strokeWidth="12"
                  fill="none"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              )}
              
              {/* Основная линия ветки */}
              <path
                d={pathD}
                stroke={isPopular ? '#ff6b6b' : color}
                strokeWidth={isPopular ? 6 : isVisited ? 4 : 2}
                fill="none"
                strokeLinecap="round"
                strokeLinejoin="round"
                opacity={selectedLocomotive ? (isVisited ? 1 : 0.3) : 0.8}
                strokeDasharray={isVisited && !isPopular ? "10,5" : "none"}
                className="branch-line"
              />
              
              {/* Стрелки направления */}
              {pathPoints.length > 1 && (
                <defs>
                  <marker
                    id={`arrowhead-${index}`}
                    markerWidth="10"
                    markerHeight="7"
                    refX="9"
                    refY="3.5"
                    orient="auto"
                  >
                    <polygon
                      points="0 0, 10 3.5, 0 7"
                      fill={isPopular ? '#ff6b6b' : color}
                      opacity={selectedLocomotive ? (isVisited ? 1 : 0.3) : 0.8}
                    />
                  </marker>
                </defs>
              )}
              
              {/* Название ветки */}
              {pathPoints.length > 2 && (
                <text
                  x={pathPoints[Math.floor(pathPoints.length / 2)]?.x}
                  y={pathPoints[Math.floor(pathPoints.length / 2)]?.y - 10}
                  textAnchor="middle"
                  className="branch-label"
                  fill={color}
                  fontSize="11"
                  fontWeight="500"
                >
                  {stationCoordinates[terminalStation]?.name?.substring(0, 20) || terminalStation}
                </text>
              )}
            </g>
          );
        })}

        {/* Отрисовка станций */}
        {stationStatistics?.slice(0, 100).map(({ station, visitCount }) => {
          const coords = stationCoordinates[station];
          if (!coords || coords.lat === null || coords.lng === null || isNaN(coords.lat)) return null;
          
          const { x, y } = projectCoordinates(coords.lat, coords.lng);
          const radius = Math.max(3, Math.min(15, (visitCount / maxVisits) * 20));
          const isDepo = station === depoStation;
          
          return (
            <g 
              key={station} 
              className="station-group"
              onMouseEnter={(e) => handleStationHover(station, e)}
              onMouseLeave={() => setTooltip(null)}
            >
              {/* Пульсация для депо */}
              {isDepo && (
                <circle
                  cx={x}
                  cy={y}
                  r={radius + 10}
                  fill="none"
                  stroke="#e74c3c"
                  strokeWidth="2"
                  opacity="0.5"
                  className="depo-pulse"
                />
              )}
              
              {/* Основной круг станции */}
              <circle
                cx={x}
                cy={y}
                r={isDepo ? 12 : radius}
                fill={isDepo ? '#e74c3c' : '#3498db'}
                stroke={isDepo ? '#c0392b' : '#2980b9'}
                strokeWidth={isDepo ? 3 : 2}
                opacity={0.9}
                filter="url(#shadow)"
                className="station-circle"
              />
              
              {/* Метка депо */}
              {isDepo && (
                <text
                  x={x}
                  y={y + 4}
                  textAnchor="middle"
                  fill="white"
                  fontSize="10"
                  fontWeight="bold"
                >
                  D
                </text>
              )}
              
              {/* Показываем число посещений для популярных станций */}
              {!isDepo && visitCount > maxVisits * 0.5 && (
                <text
                  x={x}
                  y={y - radius - 5}
                  textAnchor="middle"
                  fill="#2c3e50"
                  fontSize="9"
                  fontWeight="500"
                >
                  {visitCount}
                </text>
              )}
            </g>
          );
        })}

        {/* Легенда */}
        <g transform="translate(20, 20)">
          <rect width="180" height="120" fill="white" stroke="#ddd" rx="8" opacity="0.95" />
          <text x="15" y="25" fontSize="14" fontWeight="bold" fill="#2c3e50">Легенда</text>
          
          <circle cx="25" cy="45" r="8" fill="#e74c3c" stroke="#c0392b" strokeWidth="2" />
          <text x="40" y="49" fontSize="12" fill="#2c3e50">Депо</text>
          
          <circle cx="25" cy="65" r="6" fill="#3498db" stroke="#2980b9" strokeWidth="2" />
          <text x="40" y="69" fontSize="12" fill="#2c3e50">Станция</text>
          
          <line x1="15" y1="85" x2="45" y2="85" stroke="#ff6b6b" strokeWidth="4" strokeLinecap="round" />
          <text x="55" y="89" fontSize="12" fill="#2c3e50">Популярная ветка</text>
          
          <line x1="15" y1="105" x2="45" y2="105" stroke="#3498db" strokeWidth="2" strokeDasharray="10,5" />
          <text x="55" y="109" fontSize="12" fill="#2c3e50">Посещённая ветка</text>
        </g>
      </svg>

      {/* Tooltip */}
      {tooltip && (
        <div 
          className="map-tooltip"
          style={{ 
            left: tooltip.x + 15, 
            top: tooltip.y + 15 
          }}
        >
          <div className="tooltip-header">{tooltip.content.name}</div>
          <div className="tooltip-content">
            <div>ID: {tooltip.content.id}</div>
            {tooltip.content.isDepo ? (
              <div className="depo-badge">ДЕПО ПРИПИСКИ</div>
            ) : (
              <div>Посещений: <strong>{tooltip.content.visits}</strong></div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

export default RailwayMap;