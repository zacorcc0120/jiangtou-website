// One compressed bundle per geometry / parameter family. Only the chosen
// result is materialized; arrays shared between times are expanded on read.
const catalog = new Map();
export async function loadData(key) {
  if (!catalog.has(key)) {
    if (catalog.size >= 3) catalog.delete(catalog.keys().next().value);
    const task = fetch(new URL('./data/' + key + '.bin', import.meta.url)).then(async response => {
      if (!response.ok) throw Error('工况数据暂时不可用');
      const stream = response.body.pipeThrough(new DecompressionStream('gzip'));
      return new Response(stream).json();
    }).catch(error => { catalog.delete(key); throw error; });
    catalog.set(key, task);
  }
  return catalog.get(key);
}

export async function lookup(mod, p) {
  const args = {
    fem: [p.load_case, p.mesh_size_m, p.masonry_grade, p.timber_joint],
    thermal: [p.season, p.mesh_size_m, p.envelope, p.hour * 2],
    airflow: [p.scenario, p.opening_mode],
    daylight: [p.glazing, p.reflectance, p.mesh_size_m],
  }[mod];
  const path = [mod, ...args];
  const key = path.slice(0, {fem:3, thermal:4, airflow:1, daylight:1}[mod]).join('_');
  const [arrays, entries] = await loadData(key);
  const item = entries[path.join('_')];
  if (!item) throw Error('未找到该参数组合');
  function expand(v) {
    if (Array.isArray(v)) return v.map(expand);
    if (!v || typeof v !== 'object') return v;
    if ('@' in v) return arrays[v['@']];
    return Object.fromEntries(Object.entries(v).map(([k, child]) => [k, expand(child)]));
  }
  return structuredClone(expand(item));
}
