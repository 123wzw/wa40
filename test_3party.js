const http = require('http');
const fs = require('fs');
const FormData = require('form-data');

function uploadFile(filePath, partyIndex) {
  return new Promise((resolve, reject) => {
    const form = new FormData();
    form.append('file', fs.createReadStream(filePath));
    
    const req = http.request(`http://localhost:3000/api/upload/${partyIndex}`, {
      method: 'POST',
      headers: form.getHeaders()
    }, (res) => {
      let data = '';
      res.on('data', chunk => data += chunk);
      res.on('end', () => resolve(JSON.parse(data)));
    });
    req.on('error', reject);
    form.pipe(req);
  });
}

function postJSON(url, data) {
  return new Promise((resolve, reject) => {
    const postData = JSON.stringify(data);
    const req = http.request(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Content-Length': Buffer.byteLength(postData)
      }
    }, (res) => {
      let data = '';
      res.on('data', chunk => data += chunk);
      res.on('end', () => resolve(JSON.parse(data)));
    });
    req.on('error', reject);
    req.write(postData);
    req.end();
  });
}

async function test3PartyPSI() {
  console.log('=== 测试三方PSI功能 ===\n');
  
  try {
    console.log('1. 上传数据方A (sample_data_partyA.csv)...');
    const resultA = await uploadFile('sample_data_partyA.csv', 0);
    console.log('   成功:', resultA.message, '记录数:', resultA.recordCount);
    
    console.log('\n2. 上传数据方B (sample_data_partyB.csv)...');
    const resultB = await uploadFile('sample_data_partyB.csv', 1);
    console.log('   成功:', resultB.message, '记录数:', resultB.recordCount);
    
    console.log('\n3. 上传数据方C (sample_data_partyC.csv)...');
    const resultC = await uploadFile('sample_data_partyC.csv', 2);
    console.log('   成功:', resultC.message, '记录数:', resultC.recordCount);
    
    console.log('\n4. 执行三方PSI计算...');
    const computeResult = await postJSON('http://localhost:3000/api/psi/compute', {
      idColumn: '用户ID',
      columnMapping: ''
    });
    
    if (computeResult.success) {
      const r = computeResult.result;
      console.log(`   参与数据方数: ${r.numParties}`);
      console.log(`   总交集用户数: ${r.totalIntersectionCount}`);
      console.log(`   交集ID: ${r.intersectionIds.join(', ')}`);
      console.log(`   Pearson相关系数: ${r.correlation.toFixed(4)}`);
      console.log(`   Pairplot数据集数: ${r.pairplotData.length}`);
      
      r.partyStats.forEach((stat, idx) => {
        console.log(`   数据方${String.fromCharCode(65 + idx)}: 总数=${stat.totalCount}, 交集=${stat.intersectionCount}`);
      });
      
      console.log('\n✓ 三方PSI计算成功！');
    } else {
      console.log('✗ 计算失败:', computeResult.error);
    }
    
    console.log('\n=== 测试完成 ===');
  } catch (error) {
    console.error('测试出错:', error.message);
  }
}

test3PartyPSI();
