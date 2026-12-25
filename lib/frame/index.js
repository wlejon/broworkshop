// lib/frame: tables of typed columns, queries over them, and statistics.
//
//   import { readTable, linear } from '/lib/frame/index.js';
//
//   const t = readTable('sales.csv');
//   console.log(t.profile().text);
//   const byCity = t.filter('qty > 0').groupBy('city').agg({ sales: 'sum(price * qty)' }).sort('sales desc');
//   console.log(byCity.text());
//   console.log(linear(t, 'price ~ qty + city').text);
//
// README.md has the whole of it.

export { frame, Frame, Table, Query } from './table.js';
export { Column } from './column.js';
export { col, literal, call, when } from './expr.js';
export { functions, interpretLoops } from './compile.js';
export { readTable, loadTable, readBytes, scan, parseTable, writeTable, formatTable, toBroTable, fromSQLite } from './io.js';
export { profile } from './profile.js';
export { closeWorkers } from './parallel.js';

export { describe, quantile, median, mean, sum, variance, sd, covariance, pearson, spearman, kendall, ranked, complete } from './summary.js';
export { normal, studentT, chiSquared, fDistribution, gammaDistribution, betaDistribution, binomial, poisson, erf, erfc, lgamma } from './distributions.js';
export { tTest, anova, mannWhitney, signedRank, kruskal, chiSquare, fisher, proportion, ksTest, shapiro, correlation, correlations, adjust, pairwise, ljungBox } from './hypothesis.js';
export { meanInterval, bootstrap, permutationTest, split } from './bootstrap.js';
export { linear, robust, glm, logistic, lasso, ridge, penalized, compare, score, auc, readTerms } from './regression.js';
export { density, bandwidth, loess, movingAverage, autocorrelation, findPeriod, decompose, smooth } from './smooth.js';
export { kmeans, chooseK, dbscan, hierarchy, silhouette, pca } from './cluster.js';
export { Random } from './random.js';
export { parseSpan, trunc, addSpan, formatDate, parseISO } from './dates.js';
