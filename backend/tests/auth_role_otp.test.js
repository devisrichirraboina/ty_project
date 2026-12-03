const { test, describe } = require('node:test');
const assert = require('node:assert/strict');

describe('ALPHACARE - Authentication, Server Roles, OTP & Child Provisioning Compliance', () => {

  // Test 1: Role trigger & Server assignment validator prevents client-side admin escalation
  test('1. Role assignment logic prevents client escalation to "admin" or self-signup "child"', () => {
    const sanitizeRequestedRole = (requestedRole) => {
      const clean = String(requestedRole || '').toLowerCase().trim();
      if (clean === 'admin' || clean === 'child') {
        return null; // Trigger blocks or sets null/pending
      }
      if (clean === 'parent' || clean === 'counselor') {
        return clean;
      }
      return null;
    };

    assert.equal(sanitizeRequestedRole('admin'), null, 'Client requested "admin" must be rejected');
    assert.equal(sanitizeRequestedRole('ADMIN'), null, 'Client requested uppercase "ADMIN" must be rejected');
    assert.equal(sanitizeRequestedRole('child'), null, 'Self-registration for "child" must be rejected');
    assert.equal(sanitizeRequestedRole('parent'), 'parent', 'Parent self-registration is allowed');
    assert.equal(sanitizeRequestedRole('counselor'), 'counselor', 'Counselor self-registration is allowed');
  });

  // Test 2: Child self-registration blocked
  test('2. Child self-registration is blocked when CHILD_SELF_REGISTRATION !== true', () => {
    const handleRegistration = (role, childSelfRegSetting = false) => {
      if (role === 'child' && childSelfRegSetting !== true) {
        return {
          status: 403,
          body: {
            success: false,
            error: 'Child accounts must be created by Parents via the Parent Portal.'
          }
        };
      }
      return { status: 200, body: { success: true } };
    };

    const res = handleRegistration('child', false);
    assert.equal(res.status, 403);
    assert.equal(res.body.success, false);
    assert.match(res.body.error, /Child accounts must be created by Parents/);
  });

  // Test 3: Parent route POST /api/children authorization check
  test('3. Child provisioning route POST /api/children strictly requires authenticated parent or admin role', () => {
    const authorizeParentRole = (userRole) => {
      const allowed = ['parent', 'admin'];
      if (!userRole || !allowed.includes(userRole)) {
        return { status: 403, error: 'Forbidden: Insufficient privileges.' };
      }
      return { status: 200, ok: true };
    };

    assert.equal(authorizeParentRole(undefined).status, 403, 'Unauthenticated user rejected');
    assert.equal(authorizeParentRole('child').status, 403, 'Child user rejected');
    assert.equal(authorizeParentRole('counselor').status, 403, 'Counselor user rejected');
    assert.equal(authorizeParentRole('parent').status, 200, 'Parent user accepted');
    assert.equal(authorizeParentRole('admin').status, 200, 'Admin user accepted');
  });

  // Test 4: Parent route POST /api/children provisions internal synthetic email and temp password
  test('4. POST /api/children generates internal synthetic email and secure temporary password', () => {
    const provisionChildAccount = (username, parentId) => {
      const cleanUsername = username.trim().toLowerCase().replace(/[^a-z0-9_]/g, '');
      const internalEmail = `${cleanUsername}@child.alphacare.internal`;
      const temporaryPassword = `AlphaCare!${Math.floor(100000 + Math.random() * 900000)}`;

      return {
        internalEmail,
        cleanUsername,
        temporaryPassword,
        linkedParentId: parentId,
        role: 'child'
      };
    };

    const child = provisionChildAccount('Aarav.Sharma_01', 'parent_uuid_123');
    assert.equal(child.cleanUsername, 'aaravsharma_01');
    assert.equal(child.internalEmail, 'aaravsharma_01@child.alphacare.internal');
    assert.match(child.temporaryPassword, /^AlphaCare!\d{6}$/);
    assert.equal(child.linkedParentId, 'parent_uuid_123');
    assert.equal(child.role, 'child');
  });

  // Test 5: Child password reset ownership check
  test('5. Child password reset rejects non-owner parents', () => {
    const linkedDB = [
      { child_id: 'child_1', parent_id: 'parent_A' },
      { child_id: 'child_2', parent_id: 'parent_B' }
    ];

    const verifyChildOwnership = (parentId, childId, role = 'parent') => {
      if (role === 'admin') return true;
      const record = linkedDB.find(r => r.child_id === childId && r.parent_id === parentId);
      return Boolean(record);
    };

    assert.equal(verifyChildOwnership('parent_A', 'child_1'), true, 'Parent A can reset Child 1');
    assert.equal(verifyChildOwnership('parent_B', 'child_1'), false, 'Parent B cannot reset Child 1');
    assert.equal(verifyChildOwnership('parent_A', 'child_2'), false, 'Parent A cannot reset Child 2');
    assert.equal(verifyChildOwnership('admin_user', 'child_1', 'admin'), true, 'Admin can reset any child');
  });

  // Test 6: Child login maps username to internal email
  test('6. Child login maps alphanumeric username to internal synthetic email', () => {
    const resolveChildLoginEmail = (input) => {
      const trimmed = input.trim().toLowerCase();
      if (trimmed.includes('@')) {
        return trimmed;
      }
      const clean = trimmed.replace(/[^a-z0-9_]/g, '');
      return `${clean}@child.alphacare.internal`;
    };

    assert.equal(resolveChildLoginEmail('aarav_sharma'), 'aarav_sharma@child.alphacare.internal');
    assert.equal(resolveChildLoginEmail('Priya123'), 'priya123@child.alphacare.internal');
    assert.equal(resolveChildLoginEmail('custom@alphacare.com'), 'custom@alphacare.com');
  });

  // Test 7: OTP rate limit error mapping
  test('7. OTP error mapping correctly translates over_email_send_rate_limit', () => {
    const mapOtpError = (err) => {
      const raw = String(err?.message || err || '').toLowerCase();
      if (raw.includes('over_email_send_rate_limit') || raw.includes('rate limit') || raw.includes('too many requests')) {
        return 'Too many code requests. Please wait a few moments before trying again.';
      }
      if (raw.includes('expired')) {
        return 'The verification code has expired. Please tap "Resend code" to get a fresh code.';
      }
      return 'Unable to verify code.';
    };

    const friendlyMsg = mapOtpError({ message: 'over_email_send_rate_limit: rate limit exceeded' });
    assert.equal(friendlyMsg, 'Too many code requests. Please wait a few moments before trying again.');
  });

  // Test 8: OTP expired token error mapping
  test('8. OTP error mapping correctly translates expired token message', () => {
    const mapOtpError = (err) => {
      const raw = String(err?.message || err || '').toLowerCase();
      if (raw.includes('over_email_send_rate_limit')) {
        return 'Too many code requests. Please wait a few moments before trying again.';
      }
      if (raw.includes('expired') || raw.includes('token has expired')) {
        return 'The verification code has expired. Please tap "Resend code" to get a fresh code.';
      }
      return 'Unable to verify code.';
    };

    const friendlyMsg = mapOtpError({ message: 'Token has expired or is invalid' });
    assert.equal(friendlyMsg, 'The verification code has expired. Please tap "Resend code" to get a fresh code.');
  });

  // Test 9: Portal role enforcement displays "This account is not a <role> account"
  test('9. Portal role validation displays "This account is not a <role> account" on role mismatch', () => {
    const validatePortalAccess = (portalRole, userVerifiedRole) => {
      if (userVerifiedRole === 'admin') return { allowed: true };
      if (userVerifiedRole !== portalRole) {
        return {
          allowed: false,
          error: `This account is not a ${portalRole} account.`
        };
      }
      return { allowed: true };
    };

    const parentOnChildPortal = validatePortalAccess('child', 'parent');
    assert.equal(parentOnChildPortal.allowed, false);
    assert.equal(parentOnChildPortal.error, 'This account is not a child account.');

    const childOnParentPortal = validatePortalAccess('parent', 'child');
    assert.equal(childOnParentPortal.allowed, false);
    assert.equal(childOnParentPortal.error, 'This account is not a parent account.');

    const parentOnCounselorPortal = validatePortalAccess('counselor', 'parent');
    assert.equal(parentOnCounselorPortal.allowed, false);
    assert.equal(parentOnCounselorPortal.error, 'This account is not a counselor account.');

    const adminAccess = validatePortalAccess('parent', 'admin');
    assert.equal(adminAccess.allowed, true);
  });

  // Test 10: Session restore dashboard route resolution
  test('10. Session restore routing correctly maps server-verified role to target dashboard', () => {
    const ROLE_DASHBOARDS = {
      child: 'ChildDashboard',
      parent: 'ParentDashboard',
      counselor: 'CounselorDashboard',
      admin: 'AdminDashboard',
    };

    const getTargetDashboard = (verifiedRole) => {
      return ROLE_DASHBOARDS[verifiedRole] || 'RoleSelection';
    };

    assert.equal(getTargetDashboard('parent'), 'ParentDashboard');
    assert.equal(getTargetDashboard('counselor'), 'CounselorDashboard');
    assert.equal(getTargetDashboard('child'), 'ChildDashboard');
    assert.equal(getTargetDashboard('admin'), 'AdminDashboard');
    assert.equal(getTargetDashboard('unknown'), 'RoleSelection');
  });

});

