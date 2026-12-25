// lib/model/index.js — modelling and simulating engineered systems; README.md
// says which part is for what. Each part can be imported from its own file.
//
//   import { circuit, compile, component, mesh, heat } from "/lib/model/index.js";

export { ModelError } from "./errors.js";

// Numbers.
export { Assembler, Cholesky, LU, Sparse, leastSquaresSolve, minimumDegree, solve } from "./num/sparse.js";
export * as dense from "./num/dense.js";
export { newton } from "./num/newton.js";
export { Solution, consistent, dae, ode } from "./num/ode.js";
export { leastSquares, minimize, quadratic } from "./num/nlp.js";
export { linear } from "./num/linprog.js";

// Components joined at ports.
export { DOMAINS, component } from "./acausal/component.js";
export { compile } from "./acausal/model.js";
export * as parts from "./acausal/parts.js";

// Control.
export { KalmanFilter, System, care, dare, kalman, lqr, pid, rootLocus, ss, tf, unreachable, zpk } from "./control.js";

// Circuits.
export { Circuit, circuit } from "./circuit/circuit.js";

// Events, queues and agents.
export { Interrupted, Sim, replicate } from "./events/sim.js";
export { Level, Random, Tally, confidence, studentT } from "./events/random.js";
export { Field, World } from "./events/agents.js";

// Digital logic.
export { truthTable, verilog } from "./logic/sim.js";

// Finite elements in two dimensions.
export { circle, mesh, path, polygon, rectangle } from "./fem/mesh.js";
export { elasticity, electrostatic, heat, heating, magnetostatic, refined } from "./fem/solve.js";

// And in three.
export { Solid, extrude, layered, solid } from "./fem/solid.js";
export { heat3, heating3 } from "./fem/heat3.js";
export { buckling3, elasticity3, modes3 } from "./fem/elastic3.js";