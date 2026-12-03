# Regionalisation Calculator

**From gauged to ungauged catchments.**

The Regionalisation Calculator is a free browser app. It estimates a value you know at gauged catchments (BFI, Q95, a recession constant, a model parameter…) at ungauged catchments, using catchment attributes. It compares regression equations, donor methods and machine learning in one fair test. Then it gives you the equation, prediction intervals and a methods paragraph with references.

It is built in the same style as [Streamflow Lab](https://hpmadival.github.io/Streamflow-Lab/) and [Hydro Gap Fill](https://hpmadival.github.io/Hydro-Gap-Fill/).

Everything runs in your browser. Your data is never uploaded.

**Open it:** https://hpmadival.github.io/Regionalisation-Calculator/

## The eight steps

1. **Load your data.** One or more CSV or Excel tables, joined on the catchment ID. CAMELS-IND files work directly.
2. **Choose what to predict.** Pick the value to predict and the candidate controls. Each control shows its Pearson and Spearman correlation. Flow statistics are flagged, because they can't be used at ungauged catchments.
3. **Look at the data.** A summary table with skewness, scatter plots against each control, a correlation grid and a map.
4. **Choose methods.** Tick any of nine methods (see below) and adjust their settings.
5. **Test and compare.** Every method is tested by k-fold or leave-one-out cross-validation, with the choice of controls repeated inside each fold. Methods are ranked by NSE, KGE, RMSE, PBIAS or log error, with Moran's I to show whether errors cluster in space.
6. **Look at the equation.** Coefficients with standard errors, 95% confidence intervals, p-values and VIF, plus a sign check. Leverage and normal probability plots, random forest importance, and the genetic programming equations from short to long.
7. **Predict ungauged catchments.** Predict one catchment or a whole file. Each prediction has a 90% range and warnings when it is an extrapolation.
8. **Download results.** An Excel workbook, the cross-validated predictions, and a methods paragraph with full references.

## Methods

| Family | Method | Key reference |
|---|---|---|
| Baseline | Regional mean | — |
| Regression | Simple linear, multiple linear | Hurvich and Tsai (1989) for AICc |
| Regression | Power (log–log) and exponential (log-linear) | Thomas and Benson (1970); Duan (1983) smearing |
| Donor | Physical similarity (k nearest in standardised attribute space) | Burn (1990); Oudin et al. (2008) |
| Donor | Spatial proximity (k nearest by distance, inverse distance weights) | Merz and Blöschl (2004) |
| Machine learning | Random forest with out-of-bag permutation importance | Breiman (2001) |
| Machine learning | Genetic programming with linear scaling | Koza (1992); Keijzer (2003) |

**Regression details:**
- Controls are chosen by best-subset search (forward stepwise when there are too many combinations), scored by AICc, AIC, BIC or adjusted R².
- A VIF limit is applied, and an optional p < 0.05 rule.
- Optional weighted least squares, for example by record length (Tasker, 1980).
- Prediction intervals are classical (Helsel and Hirsch, 2002). For log equations they are worked in logs.

**Validation:**
- The whole procedure, including the choice of controls, is repeated inside each fold (Varma and Simon, 2006; Hastie et al., 2009).
- Errors are tested for spatial clustering with Moran's I and a permutation p-value (Moran, 1950).

**Extrapolation:**
- Predictions are flagged when any control is outside the gauged range.
- For regression, they are flagged when leverage is above the largest in the data. For other methods, they are flagged when the Mahalanobis distance is above the largest in the data.

## What changed from version 1

| Version 1 | Version 2 |
|---|---|
| One random train/test split; leave-one-out with the controls fixed (optimistic) | k-fold or leave-one-out cross-validation that repeats the control search in every fold |
| Best method picked on the same test set it is scored on | Ranking by cross-validated scores of the whole procedure |
| Log equations back-transformed with exp() only (predicts the median, biased low) | Optional Duan smearing correction |
| AIC | AICc as the default (better for small samples); AIC, BIC and adjusted R² available |
| Range check on each control only | Prediction intervals, plus leverage or Mahalanobis extrapolation checks |
| Regression and genetic programming only | Added regional mean baseline, physical similarity, spatial proximity and random forest |
| No spatial check of errors | Map of errors and Moran's I |
| Example CSV file and built-in example were different data | One example; the file in `examples/` is the same data as the button |

The least-squares results were checked against numpy and scipy, and they match to every digit shown.

## Put it on GitHub Pages

1. In the `Regionalisation-Calculator` repository, delete the old `assets/` folder and `guide.html` (the guide is now built into each step).
2. Upload everything in this folder: `index.html`, `css/`, `js/`, `examples/`, `README.md`, `LICENSE`, `CITATION.cff` and `.nojekyll`.
3. Pages settings stay as they are. There is no build step.

## Files

| File | What it holds |
|---|---|
| `index.html` | The page frame and the links to the chart and Excel libraries |
| `css/style.css` | The look, the same as Streamflow Lab and Hydro Gap Fill |
| `js/reg.js` | All the calculations, with no page code |
| `js/app.js` | The steps, charts, tables and downloads |
| `examples/example-catchments.csv` | 60 made-up catchments with known relations (see below) |
| `examples/example-ungauged.csv` | 6 made-up ungauged catchments |

The example data are synthetic. They were built with BFI = 0.08 + 0.30·forest + 0.08·soil depth − 0.12·hard rock + 0.002·slope + noise, Q95 = 0.02·P^1.3·soil^0.9·exp(−0.5·hard rock) × noise, and recession b = 1.05 + 0.35·aridity + 0.10·ln(soil) + noise. You can check that the calculator recovers these relations. Do not quote the example numbers as real results.

## References

- Breiman, L. (2001). Random forests. *Machine Learning*, 45, 5–32.
- Burn, D. H. (1990). Evaluation of regional flood frequency analysis with a region of influence approach. *Water Resources Research*, 26(10), 2257–2265.
- Duan, N. (1983). Smearing estimate: a nonparametric retransformation method. *Journal of the American Statistical Association*, 78(383), 605–610.
- Harrell, F. E. (2015). *Regression Modeling Strategies* (2nd ed.). Springer.
- Hastie, T., Tibshirani, R. and Friedman, J. (2009). *The Elements of Statistical Learning* (2nd ed.). Springer.
- Helsel, D. R. and Hirsch, R. M. (2002). *Statistical Methods in Water Resources*. USGS TWRI Book 4, Chapter A3.
- Hurvich, C. M. and Tsai, C.-L. (1989). Regression and time series model selection in small samples. *Biometrika*, 76(2), 297–307.
- Keijzer, M. (2003). Improving symbolic regression with interval arithmetic and linear scaling. *EuroGP 2003*, LNCS 2610, 70–82.
- Koza, J. R. (1992). *Genetic Programming*. MIT Press.
- Merz, R. and Blöschl, G. (2004). Regionalisation of catchment model parameters. *Journal of Hydrology*, 287, 95–123.
- Moran, P. A. P. (1950). Notes on continuous stochastic phenomena. *Biometrika*, 37, 17–23.
- Oudin, L. et al. (2008). Spatial proximity, physical similarity, regression and ungaged catchments: a comparison of regionalization approaches based on 913 French catchments. *Water Resources Research*, 44, W03413.
- Parajka, J. et al. (2013). Comparative assessment of predictions in ungauged basins – Part 1: Runoff-hydrograph studies. *Hydrology and Earth System Sciences*, 17, 1783–1795.
- Tasker, G. D. (1980). Hydrologic regression with weighted least squares. *Water Resources Research*, 16(6), 1107–1113.
- Thomas, D. M. and Benson, M. A. (1970). Generalization of streamflow characteristics from drainage-basin characteristics. USGS Water-Supply Paper 1975.
- Varma, S. and Simon, R. (2006). Bias in error estimation when using cross-validation for model selection. *BMC Bioinformatics*, 7, 91.

## How to cite

> Madival, H. P. (2026). *Regionalisation Calculator: a browser tool for building and testing regional estimates for ungauged catchments.* https://github.com/hpmadival/Regionalisation-Calculator

## Licence

MIT © 2026 Harshit Prakash Madival
