// Winziger Testläufer für den Browser: tests/index.html öffnen.
const norm = v => JSON.stringify(v, (k, x) => x && typeof x === 'object' && !Array.isArray(x)
  ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => (a < b ? -1 : 1))) : x);
export const assert = {
  ok(v, m) { if (!v) throw new Error(m || 'nicht erfüllt'); },
  equal(a, b, m) { if (a !== b) throw new Error(`${m || ''} erwartet ${b}, erhalten ${a}`); },
  deepEqual(a, b) { if (norm(a) !== norm(b)) throw new Error(`erwartet ${norm(b)}, erhalten ${norm(a)}`); },
};
export function test(name, fn) {
  const li = document.createElement('li');
  try { fn(); li.textContent = `OK – ${name}`; } catch (e) { li.textContent = `FEHLER – ${name}: ${e.message}`; li.style.color = 'red'; }
  document.querySelector('#out').append(li);
}
