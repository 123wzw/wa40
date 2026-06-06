const http = require('http');
const fs = require('fs');
const FormData = require('form-data');

function uploadFile(filePath, url) {
  return new Promise((resolve, reject) => {
    const form = new FormData();
    form.append('file', fs.createReadStream(filePath));
    
    const req = http.request(url, {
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

async function test() {
  console.log('=== 测试列名映射功能 ===\n');
  
  try {
    console.log('1. 上传数据方A (列名: user_id, age, amount)...');
    const resultA = await uploadFile('test_diff_cols_partyA.csv', 'http://localhost:3000/api/upload/partyA');
    console.log('   成功:', resultA.message, '记录数:', resultA.recordCount);
    console.log('   列名:', resultA.headers.join(', '));
    
    console.log('\n2. 上传数据方B (列名: uid, 年龄, 消费金额)...');
    const resultB = await uploadFile('test_diff_cols_partyB.csv', 'http://localhost:3000/api/upload/partyB');
    console.log('   成功:', resultB.message, '记录数:', resultB.recordCount);
    console.log('   列名:', resultB.headers.join(', '));
    
    console.log('\n3. 不使用列名映射执行PSI (预期: 交集为空)...');
    const noMapping = await postJSON('http://localhost:3000/api/psi/compute', {
      idColumn: '用户ID',
      columnMapping: ''
    });
    console.log('   交集数量:', noMapping.result.intersectionCount);
    console.log('   状态:', noMapping.result.intersectionCount === 0 ? '✓ 正确，无交集' : '✗ 异常');
    
    console.log('\n4. 使用列名映射执行PSI (user_id:uid, age:年龄, amount:消费金额)...');
    const withMapping = await postJSON('http://localhost:3000/api/psi/compute', {
      idColumn: '用户ID',
      columnMapping: 'user_id:uid, age:年龄, amount:消费金额'
    });
    console.log('   数据方A数量:', withMapping.result.partyACount);
    console.log('   数据方B数量:', withMapping.result.partyBCount);
    console.log('   交集数量:', withMapping.result.intersectionCount);
    console.log('   交集ID:', withMapping.result.intersectionIds.join(', '));
    console.log('   Pearson相关系数:', withMapping.result.correlation.toFixed(4));
    console.log('   列名映射应用:', withMapping.result.intersectionCount > 0 ? '✓ 成功！列名映射生效' : '✗ 失败');
    
    console.log('\n=== 测试完成 ===');
  } catch (error) {
    console.error('测试出错:', error.message);
  }
}

test();
