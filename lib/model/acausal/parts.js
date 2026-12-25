// lib/model/acausal/parts.js — components to build with, in SI units.
//
// What goes through a port is counted into the component: current, force and
// torque on it, heat, volume flow. A force source that pushes its partner with
// F has -F at its own port. A component has as many equations as it has vars,
// ports with something through them, and signal outputs.
//
//   electrical     p, n     Ground Resistor Capacitor Inductor Transformer Diode IdealDiode Switch OpAmp
//                           VoltageSource CurrentSource SignalVoltage VoltageSensor CurrentSensor
//   translational  a, b     Fixed Mass Spring Damper Friction Stop Force SignalForce PositionSensor
//   rotational     a, b     FixedShaft Inertia Torsion RotaryDamper RotaryFriction Gear Torque SignalTorque SpeedSensor
//   thermal        a, b     HeatCapacity Conductor Radiator Temperature HeatFlow HeatingResistor TemperatureSensor
//   hydraulic      a, b     Reservoir Tank Pipe Orifice Compliance FlowSource PressureSource Inertance
//   between them            Motor (p, n, shaft) Rack (shaft, rod) Cylinder (a, rod, body)
//   signal         u, y     Constant Step Ramp Sine Square Gain Sum Product Integrator FirstOrder Limiter PID Transfer()

import { component } from "./component.js";
import { ss, tf } from "../control.js";

const pair = { p: 'electrical', n: 'electrical' };
const two = (o) => ({ ports: pair, ...o, vars: { v: 0, i: 0, ...o.vars }, equations: ['v = p.v - n.v', 'i = p.i', 'p.i + n.i = 0', ...o.equations] });

// --- electrical ------------------------------------------------------------------------

export const Ground = component('Ground', { ports: { p: 'electrical' }, equations: ['p.v = 0'] });
export const Resistor = component('Resistor', two({ params: { R: 1000 }, equations: ['v = R*i'], loss: 'v*i' }));
export const Capacitor = component('Capacitor', two({ params: { C: 1e-6 }, equations: ['C*der(v) = i'], energy: '0.5*C*v^2' }));
export const Inductor = component('Inductor', two({ params: { L: 1e-3 }, equations: ['L*der(i) = v'], energy: '0.5*L*i^2' }));
export const VoltageSource = component('VoltageSource', two({ params: { V: 1 }, equations: ['v = V'], supply: '-v*i' }));
/** Drives I out of p, through the circuit and back into n. */
export const CurrentSource = component('CurrentSource', two({ params: { I: 1 }, equations: ['i = -I'], supply: '-v*i' }));
/** The voltage of the signal u. */
export const SignalVoltage = component('SignalVoltage', two({ ports: { ...pair, u: 'signal' }, equations: ['v = u'], supply: '-v*i' }));
export const Diode = component('Diode', two({ params: { Is: 1e-14, n: 1, Vt: 0.02585, Gp: 1e-12 }, equations: ['i = Is*(expl(v/(n*Vt), 40) - 1) + Gp*v'], loss: 'v*i' }));
/** Conducts with Ron above Vf, leaks Goff below. s runs along its characteristic, so the switching has one answer. */
export const IdealDiode = component('IdealDiode', two({ params: { Vf: 0, Ron: 1e-3, Goff: 1e-9 }, vars: { s: 0 }, equations: ['v = s*if(s > 0, Ron, 1) + Vf', 'i = s*if(s > 0, 1, Goff) + Goff*Vf'], loss: 'v*i' }));
/** Closed while u is above a half. */
export const Switch = component('Switch', two({ ports: { ...pair, u: 'signal' }, params: { Ron: 1e-3, Goff: 1e-9 }, equations: ['i = v*if(u > 0.5, 1/Ron, Goff)'], loss: 'v*i' }));
/** Ideal: no input current, no input voltage. It needs feedback to its n. */
export const OpAmp = component('OpAmp', { ports: { ...pair, out: 'electrical' }, equations: ['p.i = 0', 'n.i = 0', 'p.v = n.v'], supply: '-out.v*out.i' });
/** v1 = ratio v2, without loss; the second winding is p2, n2. */
export const Transformer = component('Transformer', { ports: { p: 'electrical', n: 'electrical', p2: 'electrical', n2: 'electrical' }, params: { ratio: 1 }, equations: ['p.v - n.v = ratio*(p2.v - n2.v)', 'ratio*p.i + p2.i = 0', 'p.i + n.i = 0', 'p2.i + n2.i = 0'] });
export const VoltageSensor = component('VoltageSensor', { ports: { ...pair, y: 'signal' }, equations: ['y = p.v - n.v', 'p.i = 0', 'n.i = 0'] });
export const CurrentSensor = component('CurrentSensor', { ports: { ...pair, y: 'signal' }, equations: ['y = p.i', 'p.v = n.v', 'p.i + n.i = 0'] });

// --- along a line -------------------------------------------------------------------------

const rod = { a: 'translational', b: 'translational' };

export const Fixed = component('Fixed', { ports: { a: 'translational' }, params: { s: 0 }, equations: ['a.s = s'] });
/** Both ports are at its one place. `g` is a steady acceleration along the line, such as a weight's. */
export const Mass = component('Mass', { ports: rod, params: { m: 1, g: 0 }, vars: { s: 0, v: 0 }, equations: ['a.s = s', 'b.s = s', 'der(s) = v', 'm*der(v) = a.f + b.f + m*g'], energy: '0.5*m*v^2 - m*g*s' });
export const Spring = component('Spring', { ports: rod, params: { c: 100, length: 0 }, vars: { x: 0, f: 0 }, equations: ['x = b.s - a.s - length', 'f = c*x', 'b.f = f', 'a.f = -f'], energy: '0.5*c*x^2' });
export const Damper = component('Damper', { ports: rod, params: { d: 1 }, vars: { v: 0, f: 0 }, equations: ['v = der(b.s) - der(a.s)', 'f = d*v', 'b.f = f', 'a.f = -f'], loss: 'f*v' });
/** Dry friction F with a viscous part, turned smoothly over within speed `slow`. */
export const Friction = component('Friction', { ports: rod, params: { F: 1, d: 0, slow: 1e-3 }, vars: { v: 0, f: 0 }, equations: ['v = der(b.s) - der(a.s)', 'f = F*tanh(v/slow) + d*v', 'b.f = f', 'a.f = -f'], loss: 'f*v' });
/** Pushes a and b apart when they come nearer than `gap`: stiffness c, damping d while pressed. */
export const Stop = component('Stop', { ports: rod, params: { gap: 0, c: 1e6, d: 0 }, vars: { x: 0, v: 0, f: 0 }, equations: ['x = b.s - a.s - gap', 'v = der(b.s) - der(a.s)', 'f = if(x < 0, c*x + d*v, 0)', 'b.f = f', 'a.f = -f'], energy: 'if(x < 0, 0.5*c*x^2, 0)', loss: 'if(x < 0, d*v^2, 0)' });
/** Pushes what is joined at a with F. */
export const Force = component('Force', { ports: { a: 'translational' }, params: { F: 1 }, vars: { v: 0 }, equations: ['a.f = -F', 'v = der(a.s)'], supply: 'F*v' });
export const SignalForce = component('SignalForce', { ports: { a: 'translational', u: 'signal' }, vars: { v: 0 }, equations: ['a.f = -u', 'v = der(a.s)'], supply: 'u*v' });
export const PositionSensor = component('PositionSensor', { ports: { a: 'translational', y: 'signal' }, equations: ['a.f = 0', 'y = a.s'] });

// --- about an axis --------------------------------------------------------------------------

const shaft = { a: 'rotational', b: 'rotational' };

export const FixedShaft = component('FixedShaft', { ports: { a: 'rotational' }, params: { phi: 0 }, equations: ['a.phi = phi'] });
export const Inertia = component('Inertia', { ports: shaft, params: { J: 1 }, vars: { phi: 0, w: 0 }, equations: ['a.phi = phi', 'b.phi = phi', 'der(phi) = w', 'J*der(w) = a.tau + b.tau'], energy: '0.5*J*w^2' });
export const Torsion = component('Torsion', { ports: shaft, params: { c: 100 }, vars: { x: 0, tau: 0 }, equations: ['x = b.phi - a.phi', 'tau = c*x', 'b.tau = tau', 'a.tau = -tau'], energy: '0.5*c*x^2' });
export const RotaryDamper = component('RotaryDamper', { ports: shaft, params: { d: 1 }, vars: { w: 0, tau: 0 }, equations: ['w = der(b.phi) - der(a.phi)', 'tau = d*w', 'b.tau = tau', 'a.tau = -tau'], loss: 'tau*w' });
export const RotaryFriction = component('RotaryFriction', { ports: shaft, params: { T: 1, d: 0, slow: 1e-2 }, vars: { w: 0, tau: 0 }, equations: ['w = der(b.phi) - der(a.phi)', 'tau = T*tanh(w/slow) + d*w', 'b.tau = tau', 'a.tau = -tau'], loss: 'tau*w' });
/** a turns `ratio` times as fast as b, without loss. */
export const Gear = component('Gear', { ports: shaft, params: { ratio: 10 }, equations: ['a.phi = ratio*b.phi', 'ratio*a.tau + b.tau = 0'] });
export const Torque = component('Torque', { ports: { a: 'rotational' }, params: { T: 1 }, vars: { w: 0 }, equations: ['a.tau = -T', 'w = der(a.phi)'], supply: 'T*w' });
export const SignalTorque = component('SignalTorque', { ports: { a: 'rotational', u: 'signal' }, vars: { w: 0 }, equations: ['a.tau = -u', 'w = der(a.phi)'], supply: 'u*w' });
export const SpeedSensor = component('SpeedSensor', { ports: { a: 'rotational', y: 'signal' }, equations: ['a.tau = 0', 'y = der(a.phi)'] });

// --- heat --------------------------------------------------------------------------------------

const wall = { a: 'thermal', b: 'thermal' };

/** C in J/K; its energy is counted from Tref. */
export const HeatCapacity = component('HeatCapacity', { ports: { a: 'thermal' }, params: { C: 1, Tref: 293.15 }, vars: { T: { start: 293.15 } }, equations: ['T = a.T', 'C*der(T) = a.Q'], energy: 'C*(T - Tref)' });
/** G in W/K: conduction k A / L, or convection h A. */
export const Conductor = component('Conductor', { ports: wall, params: { G: 1 }, equations: ['a.Q = G*(a.T - b.T)', 'a.Q + b.Q = 0'] });
/** Radiation between gray surfaces; Gr = emissivity * area * view factor. */
export const Radiator = component('Radiator', { ports: wall, params: { Gr: 1 }, equations: ['a.Q = 5.670374419e-8*Gr*(a.T^4 - b.T^4)', 'a.Q + b.Q = 0'] });
export const Temperature = component('Temperature', { ports: { a: 'thermal' }, params: { T: 293.15 }, equations: ['a.T = T'], supply: '-a.Q' });
/** Sends Q watts into what is joined at a. */
export const HeatFlow = component('HeatFlow', { ports: { a: 'thermal' }, params: { Q: 1 }, equations: ['a.Q = -Q'], supply: 'Q' });
/** A resistor that rises by `alpha` a kelvin from T0 and whose loss goes out at its port h. */
export const HeatingResistor = component('HeatingResistor', two({ ports: { ...pair, h: 'thermal' }, params: { R: 1, alpha: 0, T0: 293.15 }, equations: ['v = R*(1 + alpha*(h.T - T0))*i', 'h.Q = -v*i'] }));
export const TemperatureSensor = component('TemperatureSensor', { ports: { a: 'thermal', y: 'signal' }, equations: ['a.Q = 0', 'y = a.T'] });

// --- liquids ------------------------------------------------------------------------------------

const line = { a: 'hydraulic', b: 'hydraulic' }, through = ['dp = a.p - b.p', 'q = a.q', 'a.q + b.q = 0'];

/** A constant pressure, such as the open air (0). */
export const Reservoir = component('Reservoir', { ports: { a: 'hydraulic' }, params: { p: 0 }, equations: ['a.p = p'], supply: 'p*(-a.q)' });
/** Upright, of cross-section A, open above: the pressure at its foot is that of the height h. */
export const Tank = component('Tank', { ports: { a: 'hydraulic' }, params: { A: 1, rho: 1000, g: 9.80665 }, vars: { h: 0 }, equations: ['a.p = rho*g*h', 'A*der(h) = a.q'], energy: '0.5*rho*g*A*h^2' });
/** Laminar: dp = R q; for a round pipe R = 128 mu L / (pi D^4). */
export const Pipe = component('Pipe', { ports: line, params: { R: 1e6 }, vars: { dp: 0, q: 0 }, equations: [...through, 'dp = R*q'], loss: 'dp*q' });
/** Turbulent: q = Cd A sqrt(2 dp / rho), smooth through zero within dp0. */
export const Orifice = component('Orifice', { ports: line, params: { A: 1e-4, Cd: 0.62, rho: 1000, dp0: 1 }, vars: { dp: 0, q: 0 }, equations: [...through, 'q = Cd*A*sqrt(2/rho)*sqrts(dp, dp0)'], loss: 'dp*q' });
/** A closed volume of liquid (or a pipe's walls) that gives: C = volume / bulk modulus. */
export const Compliance = component('Compliance', { ports: { a: 'hydraulic' }, params: { C: 1e-12 }, vars: { p: 0 }, equations: ['a.p = p', 'C*der(p) = a.q'], energy: '0.5*C*p^2' });
/** The liquid's own inertia in a pipe: L = rho length / area. */
export const Inertance = component('Inertance', { ports: line, params: { L: 1e6 }, vars: { dp: 0, q: 0 }, equations: [...through, 'L*der(q) = dp'], energy: '0.5*L*q^2' });
/** Drives q out of b, taking it in at a. */
export const FlowSource = component('FlowSource', { ports: line, params: { q: 1e-3 }, equations: ['a.q = q', 'a.q + b.q = 0'], supply: 'q*(b.p - a.p)' });
/** Raises the pressure by dp from a to b, whatever the flow. */
export const PressureSource = component('PressureSource', { ports: line, params: { dp: 1e5 }, equations: ['b.p = a.p + dp', 'a.q + b.q = 0'], supply: 'dp*a.q' });

// --- from one kind to another ------------------------------------------------------------------------

/** A direct-current machine: k is both its volts per rad/s and its newton metres per ampere. Add an Inertia to its shaft. */
export const Motor = component('Motor', { ports: { ...pair, shaft: 'rotational' }, params: { R: 1, L: 1e-3, k: 0.05 }, vars: { i: 0, w: 0 }, equations: ['i = p.i', 'p.i + n.i = 0', 'w = der(shaft.phi)', 'p.v - n.v = R*i + L*der(i) + k*w', 'shaft.tau = -k*i'], energy: '0.5*L*i^2', loss: 'R*i^2' });
/** A pinion of radius r and its rack, or a wheel that does not slip, or a drum and its rope. */
export const Rack = component('Rack', { ports: { shaft: 'rotational', rod: 'translational' }, params: { r: 0.1 }, equations: ['rod.s = r*shaft.phi', 'shaft.tau + r*rod.f = 0'] });
/** Pressure on a piston of area A drives the rod away from the body; `dead` is the volume at no stroke, over C the liquid gives. */
export const Cylinder = component('Cylinder', { ports: { a: 'hydraulic', rod: 'translational', body: 'translational' }, params: { A: 1e-3 }, equations: ['a.q = A*(der(rod.s) - der(body.s))', 'rod.f = -A*a.p', 'body.f = A*a.p'] });

// --- signals --------------------------------------------------------------------------------------------

const out = { y: 'signal' }, inOut = { u: 'signal', y: 'signal' };

export const Constant = component('Constant', { ports: out, params: { k: 1 }, equations: ['y = k'] });
export const Step = component('Step', { ports: out, params: { t: 0, from: 0, to: 1 }, equations: ['y = if(time < t, from, to)'] });
export const Ramp = component('Ramp', { ports: out, params: { t: 0, slope: 1, most: 1e300 }, equations: ['y = if(time < t, 0, if(slope*(time - t) < most, slope*(time - t), most))'] });
export const Sine = component('Sine', { ports: out, params: { amplitude: 1, f: 1, phase: 0, offset: 0 }, equations: ['y = offset + amplitude*sin(2*pi*f*time + phase)'] });
/** `high` for the first `duty` of each period; give simulate() a maxStep below the shorter part. */
export const Square = component('Square', { ports: out, params: { low: 0, high: 1, period: 1, duty: 0.5 }, equations: ['y = if(time/period - floor(time/period) < duty, high, low)'] });
export const Gain = component('Gain', { ports: inOut, params: { k: 1 }, equations: ['y = k*u'] });
export const Sum = component('Sum', { ports: { u1: 'signal', u2: 'signal', y: 'signal' }, params: { k1: 1, k2: 1 }, equations: ['y = k1*u1 + k2*u2'] });
export const Product = component('Product', { ports: { u1: 'signal', u2: 'signal', y: 'signal' }, equations: ['y = u1*u2'] });
export const Integrator = component('Integrator', { ports: inOut, params: { k: 1 }, vars: { x: 0 }, equations: ['der(x) = k*u', 'y = x'] });
export const FirstOrder = component('FirstOrder', { ports: inOut, params: { k: 1, T: 1 }, vars: { x: 0 }, equations: ['T*der(x) = k*u - x', 'y = x'] });
export const Limiter = component('Limiter', { ports: inOut, params: { low: -1, high: 1 }, equations: ['y = if(u > high, high, if(u < low, low, u))'] });
/** From the wanted `u` and the measured `m`; its output is kept within low..high, and its integral does not wind up beyond them. */
export const PID = component('PID', {
    ports: { u: 'signal', m: 'signal', y: 'signal' }, params: { kp: 1, ki: 0, kd: 0, Tf: 0.01, low: -1e300, high: 1e300, back: 1 }, vars: { e: 0, x: 0, f: 0, raw: 0 },
    equations: ['e = u - m', 'der(x) = ki*e + back*(y - raw)', 'Tf*der(f) = e - f', 'raw = kp*e + x + kd*(e - f)/Tf', 'y = if(raw > high, high, if(raw < low, low, raw))'],
});
/** A transfer function, from its coefficients or a system of control.js, as a component with ports u and y. */
export function Transfer(num, den) {
    const S = (den ? tf(num, den) : num.A ? ss(num) : num).ss, n = S.A.length, term = (k, x) => (k === 0 ? null : `(${k})*${x}`), sum = (list) => list.filter(Boolean).join(' + ') || '0', vars = {};
    for (let i = 0; i < n; i++) vars[`x${i + 1}`] = 0;
    return component('Transfer', { ports: inOut, vars, equations: [...S.A.map((r, i) => `der(x${i + 1}) = ${sum([...Array.from(r, (k, j) => term(k, `x${j + 1}`)), term(S.B[i][0], 'u')])}`), `y = ${sum([...Array.from(S.C[0], (k, j) => term(k, `x${j + 1}`)), term(S.D[0][0], 'u')])}`] })();
}
