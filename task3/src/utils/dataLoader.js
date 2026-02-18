export const loadStationsFromFile = async () => {
  try {
    const response = await fetch('/stations.txt');
    const text = await response.text();
    
    const lines = text.split('\n');
    const stationsMap = {};

    for (let i = 1; i < lines.length; i++) {
      const line = lines[i].trim();
      if (!line) continue;
      
      const parts = line.split('\t');
      
      if (parts.length >= 1) {
        const id = parts[0].trim();
        const name = parts[1]?.trim() || id;
        const lat = parts[2] && parts[2].trim() ? parseFloat(parts[2].trim()) : null;
        const lng = parts[3] && parts[3].trim() ? parseFloat(parts[3].trim()) : null;
        
        stationsMap[id] = { id, name, lat, lng };
      }
    }
    
    console.log(`✅ Загружено станций: ${Object.keys(stationsMap).length}`);
    return stationsMap;
  } catch (error) {
    console.error("❌ Ошибка загрузки файла станций:", error);
    return {};
  }
};

export const loadVisitData = async () => {
  try {
    const response = await fetch('/visits.txt');
    const text = await response.text();
    
    const lines = text.split('\n');
    const visits = [];

    for (let i = 1; i < lines.length; i++) {
      const line = lines[i].trim();
      if (!line) continue;
      
      const parts = line.split('\t');
      
      if (parts.length >= 5) {
        visits.push({
          model: parts[0].trim(),
          locomotiveNumber: parseInt(parts[1].trim()),
          stationNumber: parts[3].trim(),
          depoStation: parts[4].trim(),
          visitTime: parts[2].trim()
        });
      }
    }
    
    console.log(`✅ Загружено записей о посещениях: ${visits.length}`);
    return visits;
  } catch (error) {
    console.error("❌ Ошибка загрузки данных о посещениях:", error);
    return [];
  }
};