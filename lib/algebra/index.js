// lib/algebra/index.js: symbolic and exact mathematics. See README.md.

import './functions.js';
import './numeric.js';
import './algebraic.js';
import './parse.js';
import { toTex } from './print.js';
import { ex } from './core.js';
import { texToMathML } from './tex/index.js';

export {
    E, EULER, Expr, FALSE, HALF, I, INF, MINUS, ONE, PI, TRUE, TWO, UNDEF, ZERO, add, cos, div, equation, ex, exp, fn, has, isInteger, isNegative, isNonneg, isPositive,
    isReal, log, mapExpr, mul, neg, num, pow, rel, signOf, sin, sqrt, sub, subs, sym, symbols, symbolsOf, tan,
} from './core.js';
export { Q, divisors, factorInt, factorial, isPrime, modinv, modpow } from './num.js';
export { diff, gradient, reIm } from './functions.js';
export { ParseError, parse } from './parse.js';
export { toTex, toText } from './print.js';
export { asPolynomials, coefficientsIn as coefficients, collect, expand, factor, factorList, gcdOf as gcd, normal, numeratorDenominator } from './normal.js';
export { assuming, expandLogs, isSame, isZero, joinLogs, simplify, trigToExp, trigToSums } from './simplify.js';
export { N, evaluate, holds, toNumber } from './numeric.js';
export { isAlgebraicZero, minimalPolynomial, rootOf } from './algebraic.js';
export { cubicRoots, realRootCount, solvePolynomial } from './polysolve.js';
export { groebner } from './groebner.js';
export { Matrix, matrix } from './matrix.js';
export { apart } from './ratint.js';
export { integrate, quadrature } from './integrate.js';
export { series } from './series.js';
export { limit } from './limits.js';
export { antidifference, product, sum } from './sums.js';
export { nsolve, polyRoots, solve, solveInequality, solveIntegers, solveSystem } from './solve.js';
export { dsolve, dsolveSystem } from './ode.js';
export { CONSTANTS, Quantity, defineUnit, dimensionOf, dimensionless, quantity, temperature } from './units.js';
export { closureOf } from './closures.js';
export { compile, compileKernel, kernelSource } from './compile.js';
export { TexError, macrosFrom, texToMathML, typeset } from './tex/index.js';
export { isTex, nameToTex, parseTeX, texToText, textToTex } from './tex/text.js';
export { definiteSteps, limitSteps, seriesSteps } from './steps/calculus.js';
export { odeSteps } from './steps/ode.js';
export { determinantSteps, eigenSteps, inverseSteps, jordanSteps, rrefSteps, svdSteps } from './steps/linear.js';
export { groebnerSteps, resultantSteps, systemSteps } from './steps/systems.js';
export { assumingSteps, conversionSteps } from './steps/units.js';
export { discriminant, resultantOf as resultant } from './resultant.js';

/** An expression, a matrix or a quantity as MathML. */
export const toMathML = (e, options = {}) => texToMathML(e && e.toTex && !e.k ? e.toTex() : toTex(ex(e)), options).mathml;
