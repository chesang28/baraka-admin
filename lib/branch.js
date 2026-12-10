// lib/branch.js
// Which branch a request is about.
//   - Staff assigned to a branch (admins.branch_id) always work in that branch.
//   - The owner and unassigned managers choose a branch; for reports they may
//     also choose "all branches" (returns null).

const supabase = require('./supabase');

async function activeBranchIds() {
  const { data } = await supabase.from('branches').select('id, is_active, is_main');
  return data || [];
}

// Returns { id } (id may be null = all branches / main branch default) or { status, error }.
async function branchFor(admin, requested, { allowAll = false } = {}) {
  const wanted = requested === undefined || requested === null || requested === '' || requested === 'all'
    ? null : Number(requested);
  if (wanted !== null && !Number.isInteger(wanted)) return { status: 400, error: 'Unknown branch.' };

  if (admin.branch_id && admin.role !== 'owner') {
    if (wanted !== null && wanted !== Number(admin.branch_id)) {
      return { status: 403, error: 'You can only work in your own branch.' };
    }
    return { id: Number(admin.branch_id) };
  }

  const branches = await activeBranchIds();
  if (wanted === null) {
    if (allowAll) return { id: null };
    const main = branches.find(b => b.is_main) || branches[0];
    return { id: main ? Number(main.id) : null };
  }
  const found = branches.find(b => Number(b.id) === wanted && b.is_active !== false);
  if (!found) return { status: 400, error: 'That branch does not exist or is closed.' };
  return { id: wanted };
}

module.exports = { branchFor };
