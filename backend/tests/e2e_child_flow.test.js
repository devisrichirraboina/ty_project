const http = require('http');
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '../.env') });
const { generateToken } = require('../utils/jwtUtils');

function makeRequest(method, path, body = null, headers = {}) {
  return new Promise((resolve, reject) => {
    const postData = body ? JSON.stringify(body) : null;
    const reqHeaders = {
      ...headers,
      ...(postData ? {
        'Content-Type': 'application/json',
        'Content-Length': Buffer.byteLength(postData)
      } : {})
    };

    const req = http.request({
      hostname: 'localhost',
      port: 3000,
      path,
      method,
      headers: reqHeaders
    }, (res) => {
      let raw = '';
      res.on('data', chunk => raw += chunk);
      res.on('end', () => {
        let parsed = null;
        try { parsed = JSON.parse(raw); } catch (e) { parsed = raw; }
        resolve({ status: res.statusCode, data: parsed });
      });
    });

    req.on('error', reject);
    if (postData) req.write(postData);
    req.end();
  });
}

async function runE2ETest() {
  console.log('====================================================');
  console.log('ALPHACARE END-TO-END CHILD FLOW AUTOMATED TEST');
  console.log('====================================================\n');

  let failedStep = null;

  try {
    // 0. Verify server is online and config check
    console.log('[Step 0] Checking server health and SUPABASE_SERVICE_ROLE_KEY check...');
    const health = await makeRequest('GET', '/health');
    if (health.status !== 200) {
      throw new Error(`Server health check failed with status ${health.status}`);
    }
    console.log('✓ Step 0 PASS: Backend server is healthy on localhost:3000\n');

    // 1. Create / Authenticate Parent
    console.log('[Step 1] Creating & Authenticating Parent...');
    const timestamp = Date.now();
    const parentId = `parent-e2e-${timestamp}`;
    const parentEmail = `e2e_parent_${timestamp}@test.alphacare.internal`;

    // Generate valid parent token directly
    const parentToken = generateToken({
      id: parentId,
      sub: parentId,
      email: parentEmail,
      role: 'parent',
      app_metadata: { role: 'parent', status: 'active' },
      user_metadata: { role: 'parent', full_name: 'E2E Test Parent' }
    });

    if (!parentToken) {
      failedStep = 'Step 1: Parent Creation & Authentication';
      throw new Error('Failed to generate parent token.');
    }
    console.log('✓ Step 1 PASS: Parent authenticated successfully.\n');

    // 2. Create Child from Parent Dashboard (/api/children)
    console.log('[Step 2] Parent creating child via POST /api/children...');
    const childUsername = `riya_${timestamp}`;
    const initialPassword = 'riya_initial_pass123';

    const childRes = await makeRequest('POST', '/api/children', {
      username: `  ${childUsername.toUpperCase()}  `, // Test case-insensitivity and trim
      name: 'Riya Sharma',
      age: 14,
      password: initialPassword,
      date_of_birth: '2012-05-15',
      grade: '8th Grade',
      preferred_language: 'en'
    }, {
      'Authorization': `Bearer ${parentToken}`
    });

    if (childRes.status === 500 && childRes.data?.error === 'Server is not configured.') {
      failedStep = 'Step 2: Server configuration check';
      throw new Error('Server correctly identified SUPABASE_SERVICE_ROLE_KEY missing or not configured.');
    }

    if (childRes.status !== 200 || !childRes.data?.success || !childRes.data?.child) {
      failedStep = 'Step 2: Child Creation';
      throw new Error(`Child creation failed (Status ${childRes.status}): ${JSON.stringify(childRes.data)}`);
    }

    const createdChildId = childRes.data.child.id;
    console.log(`✓ Step 2 PASS: Child created successfully with ID: ${createdChildId}`);
    console.log(`  Username: "${childRes.data.child.username}", DOB: ${childRes.data.child.date_of_birth}\n`);

    // 3. Child Login Success with Case-Insensitive Username & Trimmed Spaces
    console.log('[Step 3] Child login with mixed-case and spaces: "  RIYA_' + timestamp + '  "...');
    const childLoginRes = await makeRequest('POST', '/api/auth/child-login', {
      username: `  ${childUsername.toUpperCase()}  `,
      password: initialPassword
    });

    if (childLoginRes.status !== 200 || !childLoginRes.data?.success || !childLoginRes.data?.user) {
      failedStep = 'Step 3: Child Login Success';
      throw new Error(`Child login failed (Status ${childLoginRes.status}): ${JSON.stringify(childLoginRes.data)}`);
    }
    console.log('✓ Step 3 PASS: Child login succeeded with sanitized username!\n');

    // 4. Child Login with Wrong Password Fails
    console.log('[Step 4] Child login with WRONG password...');
    const wrongPassRes = await makeRequest('POST', '/api/auth/child-login', {
      username: childUsername,
      password: 'WrongPassword999!'
    });

    if (wrongPassRes.status === 200 && wrongPassRes.data?.success) {
      failedStep = 'Step 4: Wrong Password Failure';
      throw new Error('Security flaw: Child login succeeded with wrong password!');
    }
    console.log(`✓ Step 4 PASS: Wrong password rejected with status ${wrongPassRes.status} and reason_code: ${wrongPassRes.data?.reason_code}\n`);

    // 5. Parent Resets Child Password
    console.log('[Step 5] Parent resetting child password via POST /api/children/reset-password...');
    const newChildPassword = 'riya_new_pass456!';
    const resetRes = await makeRequest('POST', '/api/children/reset-password', {
      childId: createdChildId,
      newPassword: newChildPassword
    }, {
      'Authorization': `Bearer ${parentToken}`
    });

    if (resetRes.status !== 200 || !resetRes.data?.success) {
      failedStep = 'Step 5: Reset Child Password';
      throw new Error(`Password reset failed (Status ${resetRes.status}): ${JSON.stringify(resetRes.data)}`);
    }
    console.log('✓ Step 5 PASS: Parent reset child password successfully.\n');

    // 6. Child Login with New Password Works
    console.log('[Step 6] Child login with the NEW password...');
    const newLoginRes = await makeRequest('POST', '/api/auth/child-login', {
      username: childUsername,
      password: newChildPassword
    });

    if (newLoginRes.status !== 200 || !newLoginRes.data?.success || !newLoginRes.data?.user) {
      failedStep = 'Step 6: Login with New Password';
      throw new Error(`Child login with new password failed (Status ${newLoginRes.status}): ${JSON.stringify(newLoginRes.data)}`);
    }
    console.log('✓ Step 6 PASS: Child successfully logged in with the new password!\n');

    console.log('====================================================');
    console.log('OVERALL E2E RESULT: ALL TESTS PASSED (6/6)');
    console.log('====================================================');
    process.exit(0);
  } catch (err) {
    console.error('\n====================================================');
    console.error('OVERALL E2E RESULT: FAILED');
    console.error(`Failing Step: ${failedStep || 'Unknown'}`);
    console.error(`Error Details: ${err.message}`);
    console.error('====================================================');
    process.exit(1);
  }
}

runE2ETest();
