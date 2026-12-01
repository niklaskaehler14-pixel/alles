import { buildCar, step, makeOBB, applyDriver } from './softbody.js';
let fails = 0;
const ok = (c, msg) => { console.log((c ? 'OK  ' : 'FEHLER ') + msg); if (!c) fails++; };
const world = { groundY: 0, groundMu: () => 1.0, obbs: [] };
const dt = 1 / 1000;
const finite = (b) => b.x.every(Number.isFinite) && b.v.every(Number.isFinite);
const run = (bodies, secs, input) => { for (let s = 0; s < secs * 1000; s++) { if (input && s % 16 === 0) for (const b of bodies) applyDriver(b, input, 16 * dt); step(bodies, world, dt); } };

// 1) Fallen und Stehen
let car = buildCar({ y: 0.4 });
run([car], 3);
ok(finite(car), 'Stabil nach Fall');
ok(car.basis.c[1] > 0.6 && car.basis.c[1] < 1.1, 'Ruhehöhe Schwerpunkt ' + car.basis.c[1].toFixed(3));
ok(car.damage() < 0.02, 'Kein Schaden im Stand ' + car.damage().toFixed(4));

// 2) Beschleunigen
run([car], 6, { up: true });
console.log('   Tempo nach 6 s: ' + (car.basis.speed * 3.6).toFixed(1) + ' km/h');
ok(car.basis.speed * 3.6 > 70, 'Beschleunigt');
ok(Math.abs(car.basis.c[0]) < 2, 'Fährt geradeaus (x=' + car.basis.c[0].toFixed(2) + ')');

// 3) Lenken
run([car], 2, { up: true, right: true });
ok(finite(car), 'Stabil beim Lenken');
ok(car.basis.u[1] > 0.7, 'Nicht umgekippt');

// 4) Bremsen
car = buildCar({ y: 0.05 }); run([car], 1); car.setVelocity(0, 0, 25);
let tStop = -1;
for (let s = 0; s < 5000; s++) { if (s % 16 === 0) applyDriver(car, { down: true }, 0.016); step([car], world, dt); if (car.basis.speed < 0.5) { tStop = s / 1000; break; } }
ok(tStop > 1.5 && tStop < 4, 'Bremsweg 90→0 km/h in ' + tStop.toFixed(2) + ' s');

// 5) Wandcrash 60 km/h
world.obbs.push(makeOBB([0, 1.5, 30], [[1, 0, 0], [0, 1, 0], [0, 0, 1]], [10, 1.5, 1], 0.6));
car = buildCar({ y: 0.05 }); run([car], 1); car.setVelocity(0, 0, 60 / 3.6);
run([car], 4);
ok(finite(car), 'Stabil nach Crash');
const front = Math.max(...car.info.front.map((i) => car.x[i * 3 + 2]));
ok(front < 29.1, 'Nicht durch die Wand (Front z=' + front.toFixed(2) + ')');
ok(car.damage() > 0.05, 'Schaden sichtbar: ' + (car.damage() * 100).toFixed(1) + ' %');
ok(car.basis.c[1] < 3, 'Liegt auf dem Boden');

// 6) Auffahrunfall zweier Autos
world.obbs.length = 0;
const a = buildCar({ y: 0.05 }), b2 = buildCar({ y: 0.05, z: 12 });
run([a, b2], 1); a.setVelocity(0, 0, 50 / 3.6);
run([a, b2], 3);
ok(finite(a) && finite(b2), 'Stabil bei Fahrzeug-Kollision');
ok(b2.basis.vel[2] > 1 || b2.basis.c[2] > 13, 'Stoß übertragen');
ok(a.damage() > 0.01 && b2.damage() > 0.01, `Beide beschädigt: ${(a.damage()*100).toFixed(1)} % / ${(b2.damage()*100).toFixed(1)} %`);
console.log(fails ? fails + ' Fehler' : 'Alle Tests bestanden');
process.exit(fails ? 1 : 0);
