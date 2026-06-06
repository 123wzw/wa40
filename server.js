const express = require('express');
const multer = require('multer');
const cors = require('cors');
const path = require('path');
const { PSIProtocol, BloomFilter } = require('./psi');
const {
  parseCSV,
  extractIds,
  computeIntersectionData,
  pearsonCorrelation,
  generateHeatmapData,
  parseColumnMapping,
  renameColumns,
  findValue
} = require('./dataProcessor');

const app = express();
const PORT = process.env.PORT || 3000;

app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

const storage = multer.memoryStorage();
const upload = multer({ storage: storage });

let parties = [];

const PARTY_COLORS = [
  '#667eea', '#f5576c', '#48bb78', '#ed8936', '#805ad5',
  '#3182ce', '#e53e3e', '#38a169', '#dd6b20', '#5a67d8'
];
const PARTY_ICONS = ['📊', '📈', '📉', '📋', '📑', '📌', '📎', '🗂️', '📁', '📂'];

function getPartyDisplayName(index) {
  return String.fromCharCode(65 + index);
}

function parseMultiPartyMapping(mappingStr, numParties) {
  if (!mappingStr || mappingStr.trim() === '') {
    return Array(numParties).fill(null).map(() => ({}));
  }
  
  const mappings = Array(numParties).fill(null).map(() => ({}));
  const groups = mappingStr.split(';');
  
  groups.forEach((group, groupIdx) => {
    const trimmedGroup = group.trim();
    if (!trimmedGroup) return;
    
    const columns = trimmedGroup.split(',').map(s => s.trim());
    if (columns.length <= 1) return;
    
    const canonicalName = columns[0];
    for (let i = 1; i < columns.length && i < numParties; i++) {
      if (columns[i]) {
        mappings[i][columns[i]] = canonicalName;
      }
    }
  });
  
  return mappings;
}

function computeNWayIntersection(idSets, bfSize = 10000, numHashes = 5) {
  if (idSets.length < 2) return idSets[0] || [];
  
  const [firstSet, ...otherSets] = idSets;
  
  const combinedBF = new BloomFilter(bfSize, numHashes);
  otherSets.forEach(ids => {
    ids.forEach(id => combinedBF.add(id));
  });
  
  const numOthers = otherSets.length;
  const tempBF = new BloomFilter(bfSize, numHashes);
  let intersection = firstSet.filter(id => {
    let count = 0;
    for (let i = 0; i < numHashes; i++) {
      const pos = tempBF._hash(id, i);
      if (combinedBF.bitArray[pos] === 1) count++;
    }
    return count === numHashes;
  });
  
  otherSets.forEach(ids => {
    const idSet = new Set(ids);
    intersection = intersection.filter(id => idSet.has(id));
  });
  
  return intersection;
}

function mergePartyData(intersectionIds, partiesData, idColumn) {
  const merged = new Map();
  const ageKeys = ['年龄', 'age', 'Age', 'AGE'];
  const amountKeys = ['消费金额', 'amount', 'Amount', 'AMOUNT', '消费', '消费额'];
  
  intersectionIds.forEach(id => {
    merged.set(id, { id, sources: [] });
  });
  
  partiesData.forEach((party, idx) => {
    const fieldMap = new Map();
    party.forEach(row => {
      const rid = row[idColumn];
      if (rid) fieldMap.set(rid, row);
    });
    
    intersectionIds.forEach(id => {
      const rec = fieldMap.get(id);
      if (rec && merged.has(id)) {
        const entry = merged.get(id);
        entry.sources.push(idx);
        const age = findValue(rec, ageKeys);
        const amount = findValue(rec, amountKeys);
        if (!isNaN(age) && entry.age === undefined) entry.age = age;
        if (!isNaN(amount) && entry.amount === undefined) entry.amount = amount;
        if (!entry[`age_party${idx}`] && !isNaN(age)) entry[`age_party${idx}`] = age;
        if (!entry[`amount_party${idx}`] && !isNaN(amount)) entry[`amount_party${idx}`] = amount;
      }
    });
  });
  
  return Array.from(merged.values()).filter(d => d.age !== undefined && d.amount !== undefined);
}

function generatePairplotData(partiesData, idColumn) {
  const datasets = [];
  const ageKeys = ['年龄', 'age', 'Age', 'AGE'];
  const amountKeys = ['消费金额', 'amount', 'Amount', 'AMOUNT', '消费', '消费额'];
  
  partiesData.forEach((party, idx) => {
    const points = [];
    party.forEach(row => {
      const age = findValue(row, ageKeys);
      const amount = findValue(row, amountKeys);
      const id = row[idColumn];
      if (!isNaN(age) && !isNaN(amount)) {
        points.push({ x: age, y: amount, id: id });
      }
    });
    datasets.push({
      partyIndex: idx,
      partyName: `数据方 ${getPartyDisplayName(idx)}`,
      color: PARTY_COLORS[idx % PARTY_COLORS.length],
      points: points,
      count: points.length
    });
  });
  
  return datasets;
}

app.post('/api/upload/:partyIndex', upload.single('file'), (req, res) => {
  try {
    const partyIndex = parseInt(req.params.partyIndex);
    if (isNaN(partyIndex) || partyIndex < 0) {
      return res.status(400).json({ error: '无效的数据方索引' });
    }
    
    if (!req.file) {
      return res.status(400).json({ error: '未上传文件' });
    }
    
    const content = req.file.buffer.toString('utf-8');
    const { headers, rows } = parseCSV(content);
    
    if (rows.length === 0) {
      return res.status(400).json({ error: 'CSV文件为空或格式错误' });
    }
    
    parties[partyIndex] = {
      headers,
      rows,
      fileName: req.file.originalname,
      color: PARTY_COLORS[partyIndex % PARTY_COLORS.length],
      icon: PARTY_ICONS[partyIndex % PARTY_ICONS.length]
    };
    
    res.json({
      success: true,
      message: `数据提供方${getPartyDisplayName(partyIndex)}文件上传成功`,
      partyIndex: partyIndex,
      recordCount: rows.length,
      headers: headers,
      color: parties[partyIndex].color,
      icon: parties[partyIndex].icon
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

app.post('/api/psi/compute', (req, res) => {
  try {
    const validParties = parties.filter(p => p !== null && p !== undefined);
    
    if (validParties.length < 2) {
      return res.status(400).json({ error: '请至少上传两方的数据文件' });
    }
    
    const defaultIdColumn = req.body.idColumn || '用户ID';
    const bfSize = req.body.bfSize || 10000;
    const numHashes = req.body.numHashes || 5;
    const columnMappingStr = req.body.columnMapping || '';
    
    const numParties = parties.length;
    const columnMappings = parseMultiPartyMapping(columnMappingStr, numParties);
    
    let actualIdColumn = defaultIdColumn;
    const firstGroup = columnMappingStr.split(';')[0];
    if (firstGroup) {
      const firstCol = firstGroup.split(',')[0];
      if (firstCol && firstCol.trim()) actualIdColumn = firstCol.trim();
    }
    
    const processedParties = parties.map((party, idx) => {
      if (!party) return null;
      return renameColumns(party.rows, columnMappings[idx] || {});
    });
    
    const idSets = processedParties.map(p => p ? extractIds(p, actualIdColumn) : []).filter(Boolean);
    const intersectionIds = computeNWayIntersection(idSets, bfSize, numHashes);
    
    const validProcessedParties = processedParties.filter(Boolean);
    const intersectionData = mergePartyData(intersectionIds, validProcessedParties, actualIdColumn);
    
    const ages = intersectionData.map(d => d.age).filter(v => !isNaN(v));
    const amounts = intersectionData.map(d => d.amount).filter(v => !isNaN(v));
    const correlation = (ages.length >= 2 && amounts.length >= 2) 
      ? pearsonCorrelation(ages, amounts) 
      : 0;
    
    const heatmapData = generateHeatmapData(intersectionData, 5, 5);
    const pairplotData = generatePairplotData(validProcessedParties, actualIdColumn);
    
    const partyStats = validParties.map((party, idx) => ({
      partyIndex: idx,
      partyName: `数据方 ${getPartyDisplayName(idx)}`,
      fileName: party.fileName,
      totalCount: party.rows.length,
      intersectionCount: idSets[idx] ? idSets[idx].filter(id => intersectionIds.includes(id)).length : 0,
      color: party.color,
      icon: party.icon
    }));
    
    res.json({
      success: true,
      result: {
        numParties: validParties.length,
        partyStats: partyStats,
        totalIntersectionCount: intersectionIds.length,
        intersectionIds: intersectionIds,
        intersectionData: intersectionData,
        correlation: correlation,
        heatmapData: heatmapData,
        pairplotData: pairplotData,
        actualIdColumn: actualIdColumn,
        statistics: ages.length > 0 ? {
          ageMin: Math.min(...ages),
          ageMax: Math.max(...ages),
          ageMean: ages.reduce((a, b) => a + b, 0) / ages.length,
          amountMin: Math.min(...amounts),
          amountMax: Math.max(...amounts),
          amountMean: amounts.reduce((a, b) => a + b, 0) / amounts.length
        } : null
      }
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

app.get('/api/status', (req, res) => {
  const status = parties.map((party, idx) => {
    if (!party) return null;
    return {
      partyIndex: idx,
      fileName: party.fileName,
      recordCount: party.rows.length,
      color: party.color,
      icon: party.icon
    };
  }).filter(Boolean);
  
  res.json({
    parties: status,
    count: status.length
  });
});

app.post('/api/reset', (req, res) => {
  parties = [];
  res.json({ success: true, message: '所有数据已重置' });
});

app.post('/api/party/:partyIndex/remove', (req, res) => {
  const partyIndex = parseInt(req.params.partyIndex);
  if (!isNaN(partyIndex) && partyIndex >= 0 && partyIndex < parties.length) {
    parties[partyIndex] = null;
  }
  res.json({ success: true, message: `数据方${getPartyDisplayName(partyIndex)}已移除` });
});

app.listen(PORT, () => {
  console.log(`隐私计算平台服务器运行在 http://localhost:${PORT}`);
  console.log(`支持任意N方数据接入 (N≥2)`);
});
