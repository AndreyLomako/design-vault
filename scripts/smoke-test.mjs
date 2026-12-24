import sharp from '../server/node_modules/sharp/lib/index.js';

const BASE_URL = (process.env.DESIGN_VAULT_URL || 'http://localhost:4310').replace(/\/+$/, '');
const TOKEN = process.env.API_TOKEN || 'dv_local_team_token_2026';

function assert(cond, msg) {
  if (!cond) {
    throw new Error(`ASSERTION FAILED: ${msg}`);
  }
}

async function createSyntheticLandingPng() {
  // 1440x4200 tall mockup with 4 distinct visual sections separated by calm seams
  const svg = `
  <svg width="1440" height="4200" xmlns="http://www.w3.org/2000/svg">
    <!-- Section 1: Dark Editorial Hero (0..1080) -->
    <rect x="0" y="0" width="1440" height="1080" fill="#141413"/>
    <rect x="96" y="72" width="180" height="24" fill="#F6F5F1"/>
    <rect x="1160" y="64" width="184" height="40" fill="#C84B31"/>
    <rect x="96" y="280" width="920" height="140" fill="#F6F5F1"/>
    <rect x="96" y="460" width="640" height="36" fill="#9E9A90"/>
    <rect x="96" y="560" width="260" height="60" fill="#C84B31"/>
    <rect x="900" y="540" width="444" height="420" fill="#2A2A27"/>

    <!-- Calm seam (1080..1200) -->
    <rect x="0" y="1080" width="1440" height="120" fill="#F6F5F1"/>

    <!-- Section 2: Warm Light Services Grid (1200..2260) -->
    <rect x="0" y="1200" width="1440" height="1060" fill="#F6F5F1"/>
    <rect x="96" y="1260" width="420" height="56" fill="#141413"/>
    <rect x="96" y="1380" width="390" height="360" fill="#FFFFFF" stroke="#E3E0D8" stroke-width="2"/>
    <rect x="525" y="1380" width="390" height="360" fill="#FFFFFF" stroke="#E3E0D8" stroke-width="2"/>
    <rect x="954" y="1380" width="390" height="360" fill="#FFFFFF" stroke="#E3E0D8" stroke-width="2"/>
    <rect x="96" y="1800" width="1248" height="360" fill="#EFEDE7"/>

    <!-- Calm seam (2260..2380) -->
    <rect x="0" y="2260" width="1440" height="120" fill="#FFFFFF"/>

    <!-- Section 3: Pricing / Specialists (2380..3420) -->
    <rect x="0" y="2380" width="1440" height="1040" fill="#FFFFFF"/>
    <rect x="96" y="2460" width="520" height="52" fill="#141413"/>
    <rect x="96" y="2580" width="600" height="720" fill="#F6F5F1" stroke="#E3E0D8" stroke-width="2"/>
    <rect x="744" y="2580" width="600" height="720" fill="#F6F5F1" stroke="#E3E0D8" stroke-width="2"/>

    <!-- Calm seam (3420..3520) -->
    <rect x="0" y="3420" width="1440" height="100" fill="#141413"/>

    <!-- Section 4: Dark Footer (3520..4200) -->
    <rect x="0" y="3520" width="1440" height="680" fill="#141413"/>
    <rect x="96" y="3620" width="560" height="72" fill="#F6F5F1"/>
    <rect x="96" y="3760" width="240" height="48" fill="#C84B31"/>
    <rect x="96" y="4040" width="1248" height="2" fill="#2E2E2B"/>
  </svg>`;

  return sharp(Buffer.from(svg)).png().toBuffer();
}

async function mcpCall(method, params = {}, id = 1) {
  const res = await fetch(`${BASE_URL}/mcp`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json, text/event-stream',
      Authorization: `Bearer ${TOKEN}`,
    },
    body: JSON.stringify({ jsonrpc: '2.0', id, method, params }),
  });
  const text = await res.text();
  assert(res.ok, `MCP ${method} HTTP failed: ${res.status} ${text}`);
  const body = JSON.parse(text);
  if (body.error) {
    throw new Error(`MCP ${method} RPC error: ${JSON.stringify(body.error)}`);
  }
  return body.result;
}

async function main() {
  console.log(`Running Design Vault E2E Smoke Test against ${BASE_URL}...`);

  // 1. Health & Studio HTML
  const health = await fetch(`${BASE_URL}/health`).then((r) => r.json());
  assert(health.status === 'ok', 'Health check failed');
  const html = await fetch(`${BASE_URL}/`).then((r) => r.text());
  assert(html.includes('Design Vault'), 'Studio UI index.html not served');
  console.log('  [1/7] Health & Studio UI OK');

  // 2. MCP auth protection check
  const unauth = await fetch(`${BASE_URL}/mcp`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' }),
  });
  assert(unauth.status === 401, `Expected 401 without token, got ${unauth.status}`);
  console.log('  [2/7] MCP Bearer auth protection OK');

  // 3. Create synthetic project + upload tall 1440x4200 mockup
  const createRes = await fetch(`${BASE_URL}/api/projects`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      name: '__smoke_test_clinic__',
      niche: 'medicine',
      mood: 'warm swiss editorial',
      style_tags: ['editorial', 'minimal', 'warm'],
      is_gold_standard: true,
    }),
  }).then((r) => r.json());
  const projectId = createRes.project.id;
  assert(projectId, 'Project creation failed');

  try {
    const pngBuf = await createSyntheticLandingPng();
    const form = new FormData();
    form.append('page_type', 'home');
    form.append('files', new Blob([pngBuf], { type: 'image/png' }), 'home-landing.png');

    const uploadRes = await fetch(`${BASE_URL}/api/projects/${projectId}/screens`, {
      method: 'POST',
      body: form,
    }).then((r) => r.json());

    assert(uploadRes.screens?.length === 1, 'Expected 1 uploaded screen');
    const screen = uploadRes.screens[0];
    assert(screen.slices?.length >= 3, `Expected >=3 smart slices for 4200px page, got ${screen.slices?.length}`);
    assert(screen.palette?.length >= 3, 'Expected extracted hex palette swatches');
    console.log(
      `  [3/7] Upload + Smart Slicing OK (${screen.width}x${screen.height} -> ${screen.slices.length} slices, ${screen.palette.length} hex swatches)`
    );

    // 4. MCP initialize & tools/list
    await mcpCall('initialize', {
      protocolVersion: '2025-03-26',
      capabilities: {},
      clientInfo: { name: 'smoke-test', version: '1.0.0' },
    });
    const toolsList = await mcpCall('tools/list', {}, 2);
    const toolNames = toolsList.tools.map((t) => t.name);
    for (const expected of [
      'list_design_styles',
      'search_references',
      'get_project_dna',
      'get_screen_visuals',
      'get_component_examples',
      'list_unindexed_projects',
      'save_project_dna',
    ]) {
      assert(toolNames.includes(expected), `Missing MCP tool: ${expected}`);
    }
    console.log(`  [4/7] MCP initialize & tools/list OK (${toolNames.length} tools)`);

    // 5. MCP list_unindexed_projects + get_screen_visuals (ImageContent check!)
    const unindexedRes = await mcpCall('tools/call', { name: 'list_unindexed_projects', arguments: {} }, 3);
    const unindexedData = JSON.parse(unindexedRes.content[0].text);
    assert(
      unindexedData.projects.some((p) => p.id === projectId),
      'Uploaded project should appear in list_unindexed_projects'
    );

    const visualsRes = await mcpCall(
      'tools/call',
      {
        name: 'get_screen_visuals',
        arguments: { project_id: projectId, limit: 3 },
      },
      4
    );
    const imageBlocks = visualsRes.content.filter((c) => c.type === 'image');
    assert(imageBlocks.length >= 2, `Expected MCP image blocks, got ${imageBlocks.length}`);
    assert(imageBlocks[0].mimeType === 'image/webp' && imageBlocks[0].data.length > 500, 'Invalid WebP image block');
    console.log(`  [5/7] MCP get_screen_visuals OK (${imageBlocks.length} crisp WebP image blocks returned)`);

    // 6. MCP save_project_dna + search_references + get_component_examples
    const firstSliceId = screen.slices[0].id;
    const secondSliceId = screen.slices[1].id;
    const saveRes = await mcpCall(
      'tools/call',
      {
        name: 'save_project_dna',
        arguments: {
          project_id: projectId,
          niche: 'dentistry-medicine',
          mood: 'warm editorial luxury',
          style_tags: ['editorial', 'swiss-grid', 'warm-minimal'],
          polarity: 'light',
          design_dna: {
            aesthetic_archetype: 'Warm Swiss Editorial Medical',
            summary: 'Calm high-trust layout with dark hero anchor and warm paper service grids.',
            signature_moves: ['1px stone dividers', 'dark-to-light rhythm', 'restrained terracotta accent'],
            best_used_for: ['dentistry', 'medical', 'architecture'],
          },
          slice_annotations: [
            { slice_id: firstSliceId, section_type: 'hero', components: ['split-hero'], caption: 'Dark editorial hero' },
            { slice_id: secondSliceId, section_type: 'services', components: ['3-col-service-grid'], caption: 'Warm service cards' },
          ],
        },
      },
      5
    );
    const saveData = JSON.parse(saveRes.content[0].text);
    assert(saveData.saved === true && saveData.updated_slices === 2, 'save_project_dna failed');

    const searchRes = await mcpCall(
      'tools/call',
      { name: 'search_references', arguments: { query: 'dentistry', niche: 'dentistry' } },
      6
    );
    const searchData = JSON.parse(searchRes.content[0].text);
    assert(searchData.matches[0]?.project?.id === projectId, 'search_references did not rank indexed project first');

    const compRes = await mcpCall(
      'tools/call',
      { name: 'get_component_examples', arguments: { pattern: 'services', include_images: true } },
      7
    );
    assert(compRes.content.some((c) => c.type === 'image'), 'get_component_examples did not return image');
    console.log('  [6/7] MCP save_project_dna, search_references & get_component_examples OK');

    // 7. Connect endpoints & SKILL.md download
    const connectCfg = await fetch(`${BASE_URL}/api/connect/config`).then((r) => r.json());
    assert(connectCfg.clients?.antigravity && connectCfg.clients?.claude && connectCfg.clients?.codex, 'Connect config incomplete');
    const skillMd = await fetch(`${BASE_URL}/api/connect/skill/SKILL.md`).then((r) => r.text());
    assert(skillMd.includes('One Anchor, One Wave'), 'SKILL.md endpoint failed');
    console.log('  [7/7] Connect config & SKILL.md endpoints OK');

    console.log('\nALL E2E CHECKS PASSED!');
  } finally {
    await fetch(`${BASE_URL}/api/projects/${projectId}`, { method: 'DELETE' });
  }
}

main().catch((err) => {
  console.error('\nSMOKE TEST FAILED:', err);
  process.exit(1);
});
