function parseCSV(data) {
  const lines = data.trim().split('\n');
  if (lines.length < 2) return { headers: [], rows: [] };
  
  const headers = lines[0].split(',').map(h => h.trim());
  const rows = [];
  
  for (let i = 1; i < lines.length; i++) {
    const values = lines[i].split(',').map(v => v.trim());
    if (values.length === headers.length) {
      const row = {};
      headers.forEach((header, idx) => {
        row[header] = values[idx];
      });
      rows.push(row);
    }
  }
  
  return { headers, rows };
}

function extractIds(rows, idColumn = '用户ID') {
  return rows.map(row => row[idColumn]).filter(id => id !== undefined && id !== '');
}

function extractFieldMap(rows, idColumn = '用户ID') {
  const map = new Map();
  rows.forEach(row => {
    const id = row[idColumn];
    if (id) {
      map.set(id, { ...row });
    }
  });
  return map;
}

function extractFieldValues(rows, field, idColumn = '用户ID') {
  const values = [];
  rows.forEach(row => {
    if (row[field] !== undefined && row[field] !== '') {
      const val = parseFloat(row[field]);
      if (!isNaN(val)) {
        values.push({ id: row[idColumn], value: val });
      }
    }
  });
  return values;
}

function pearsonCorrelation(x, y) {
  if (x.length !== y.length || x.length < 2) return 0;
  
  const n = x.length;
  let sumX = 0, sumY = 0, sumXY = 0;
  let sumX2 = 0, sumY2 = 0;
  
  for (let i = 0; i < n; i++) {
    sumX += x[i];
    sumY += y[i];
    sumXY += x[i] * y[i];
    sumX2 += x[i] * x[i];
    sumY2 += y[i] * y[i];
  }
  
  const numerator = n * sumXY - sumX * sumY;
  const denominator = Math.sqrt(
    (n * sumX2 - sumX * sumX) * (n * sumY2 - sumY * sumY)
  );
  
  if (denominator === 0) return 0;
  return numerator / denominator;
}

function findValue(record, possibleKeys) {
  for (const key of possibleKeys) {
    if (record[key] !== undefined && record[key] !== '') {
      return parseFloat(record[key]);
    }
  }
  return NaN;
}

function computeIntersectionData(intersectionIds, dataA, dataB, idColumn = '用户ID') {
  const mapA = extractFieldMap(dataA, idColumn);
  const mapB = extractFieldMap(dataB, idColumn);
  
  const ageKeys = ['年龄', 'age', 'Age', 'AGE'];
  const amountKeys = ['消费金额', 'amount', 'Amount', 'AMOUNT', '消费', '消费额'];
  
  const result = [];
  intersectionIds.forEach(id => {
    const recA = mapA.get(id);
    const recB = mapB.get(id);
    if (recA && recB) {
      const ageA = findValue(recA, ageKeys);
      const ageB = findValue(recB, ageKeys);
      const amountA = findValue(recA, amountKeys);
      const amountB = findValue(recB, amountKeys);
      
      result.push({
        id,
        age: !isNaN(ageA) ? ageA : ageB,
        amount: !isNaN(amountA) ? amountA : amountB
      });
    }
  });
  
  return result;
}

function parseColumnMapping(mappingStr) {
  if (!mappingStr || mappingStr.trim() === '') return { partyA: {}, partyB: {} };
  
  const mappings = { partyA: {}, partyB: {} };
  const pairs = mappingStr.split(',');
  
  pairs.forEach(pair => {
    const trimmedPair = pair.trim();
    if (trimmedPair.includes(':')) {
      const [a, b] = trimmedPair.split(':').map(s => s.trim());
      if (a && b) {
        mappings.partyB[b] = a;
      }
    }
  });
  
  return mappings;
}

function renameColumns(rows, columnMap) {
  if (!columnMap || Object.keys(columnMap).length === 0) return rows;
  
  return rows.map(row => {
    const newRow = { ...row };
    Object.keys(columnMap).forEach(oldName => {
      const newName = columnMap[oldName];
      if (oldName in newRow && !(newName in newRow)) {
        newRow[newName] = newRow[oldName];
      }
    });
    return newRow;
  });
}

function renameHeaders(headers, columnMap) {
  if (!columnMap || Object.keys(columnMap).length === 0) return headers;
  
  return headers.map(h => columnMap[h] || h);
}

function generateHeatmapData(data, ageBins = 5, amountBins = 5) {
  if (data.length === 0) return { matrix: [], xLabels: [], yLabels: [] };
  
  const ages = data.map(d => d.age).filter(v => !isNaN(v));
  const amounts = data.map(d => d.amount).filter(v => !isNaN(v));
  
  const minAge = Math.min(...ages);
  const maxAge = Math.max(...ages);
  const minAmount = Math.min(...amounts);
  const maxAmount = Math.max(...amounts);
  
  const ageStep = (maxAge - minAge) / ageBins || 1;
  const amountStep = (maxAmount - minAmount) / amountBins || 1;
  
  const matrix = Array(ageBins).fill(null).map(() => Array(amountBins).fill(0));
  const xLabels = [];
  const yLabels = [];
  
  for (let i = 0; i < ageBins; i++) {
    yLabels.push(`${Math.round(minAge + i * ageStep)}-${Math.round(minAge + (i + 1) * ageStep)}`);
  }
  for (let j = 0; j < amountBins; j++) {
    xLabels.push(`${Math.round(minAmount + j * amountStep)}-${Math.round(minAmount + (j + 1) * amountStep)}`);
  }
  
  data.forEach(d => {
    if (isNaN(d.age) || isNaN(d.amount)) return;
    let ageBin = Math.floor((d.age - minAge) / ageStep);
    let amountBin = Math.floor((d.amount - minAmount) / amountStep);
    ageBin = Math.min(ageBin, ageBins - 1);
    amountBin = Math.min(amountBin, amountBins - 1);
    if (ageBin >= 0 && amountBin >= 0) {
      matrix[ageBin][amountBin]++;
    }
  });
  
  return { matrix, xLabels, yLabels };
}

module.exports = {
  parseCSV,
  extractIds,
  extractFieldMap,
  extractFieldValues,
  pearsonCorrelation,
  computeIntersectionData,
  generateHeatmapData,
  parseColumnMapping,
  renameColumns,
  renameHeaders,
  findValue
};
