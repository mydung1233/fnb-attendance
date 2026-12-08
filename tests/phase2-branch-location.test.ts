import fs from 'node:fs';
import path from 'node:path';

describe('Phase 2 branch location/network contracts', () => {
  test('migration adds nullable IPv4 and guarded verification flag without changing prior migrations', () => {
    const migration = fs.readFileSync(path.join(process.cwd(), 'supabase', 'migrations', '202612020001_phase2_branch_location_network_config.sql'), 'utf8');
    expect(migration).toContain('wifi_public_ipv4 inet');
    expect(migration).toContain('wifi_verification_enabled boolean not null default false');
    expect(migration).toContain('family(wifi_public_ipv4) = 4');
    expect(migration).toContain('branches_wifi_verification_requires_ipv4');
    expect(migration).not.toContain('drop column');
  });

  test('Geoapify UI uses the server proxy and does not expose a provider key to mobile', () => {
    const placesService = fs.readFileSync(path.join(process.cwd(), 'src', 'services', 'geoapify.service.ts'), 'utf8');
    const autocomplete = fs.readFileSync(path.join(process.cwd(), 'src', 'components', 'branches', 'AddressAutocomplete.tsx'), 'utf8');
    expect(placesService).toContain("admin-places-proxy");
    expect(autocomplete).toContain('setTimeout');
    expect(autocomplete).not.toContain('GEOAPIFY_API_KEY');
  });

  test('branch map and Wi-Fi contracts stay server-safe', () => {
    const map = fs.readFileSync(path.join(process.cwd(), 'src', 'components', 'branches', 'BranchMap.native.tsx'), 'utf8') + fs.readFileSync(path.join(process.cwd(), 'src', 'components', 'branches', 'BranchMap.web.tsx'), 'utf8');
    const network = fs.readFileSync(path.join(process.cwd(), 'src', 'services', 'network.service.ts'), 'utf8');
    const proxy = fs.readFileSync(path.join(process.cwd(), 'supabase', 'functions', 'admin-places-proxy', 'index.ts'), 'utf8');
    const tileProxy = fs.readFileSync(path.join(process.cwd(), 'supabase', 'functions', 'admin-map-tiles', 'index.ts'), 'utf8');
    const tileQueue = fs.readFileSync(path.join(process.cwd(), 'src', 'services', 'mapTileQueue.ts'), 'utf8');
    expect(map).not.toContain('tile.openstreetmap');
    expect(map).not.toContain('tile.openstreetmap.fr');
    expect(map).toContain('markerMoved');
    expect(map).toContain('circle');
    expect(network).toContain('NetworkStateType.WIFI');
    expect(network).toContain('NetworkStateType.CELLULAR');
    expect(proxy).toContain("action === 'reverse'");
    expect(proxy).toContain('GEOAPIFY_API_KEY');
    expect(tileProxy).toContain('maps.geoapify.com');
    expect(tileProxy).toContain('GEOAPIFY_API_KEY');
    expect(tileProxy).toContain("'X-RateLimit-Source': 'edge-function'");
    expect(tileProxy).toContain("'X-RateLimit-Source': 'geoapify'");
    expect(tileQueue).toContain('MAX_STARTS_PER_SECOND = 4');
    expect(tileQueue).toContain('Retry-After');
    expect(tileQueue).toContain('MAX_RETRIES = 2');
  });

  test('known coordinate fallback is not treated as a confirmed location', () => {
    const validation = fs.readFileSync(path.join(process.cwd(), 'src', 'phase2', 'validation.ts'), 'utf8');
    const detail = fs.readFileSync(path.join(process.cwd(), 'src', 'components', 'branches', 'BranchDetailScreen.tsx'), 'utf8');
    expect(validation).toContain('isFallbackCoordinate');
    expect(detail).toContain('!isFallbackCoordinate');
  });
});
