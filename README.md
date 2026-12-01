# Regionalisation Calculator

A free browser tool for building **regional equations**: it links a value you know at gauged catchments (base flow index, low flow, recession exponent, a model parameter…) to catchment attributes, so the value can be estimated at **ungauged catchments**.

**Open it:** https://hpmadival.github.io/regionalisation-calculator/

Your data never leaves your computer. Everything runs in the browser; there is nothing to install.

## What it does

The calculator works in six steps:

1. **Load data.** Load one or more CSV or Excel tables, which are joined on the gauge id.
2. **Choose.** Pick the value to predict (the target) and the attributes that may control it. It warns you about controls that are really other flow statistics.
3. **Check.** See a summary of each variable, scatter plots of the target against each control, and a correlation grid that shows controls repeating each other.
4. **Fit.** Fit five types of equation at once: simple linear, multiple linear, power, exponential and genetic programming (symbolic regression). Each is built on training catchments and scored on hidden test catchments.
5. **Compare.** A ranking table shows the scores. You also get:
   - figures of observed against predicted values and of residuals
   - a map of the errors, if your table has latitude and longitude
   - coefficients with p-values and VIF
   - genetic programming equations listed from short to long
6. **Predict and report.** Predict for one ungauged catchment or a whole list, get warnings when values are outside the training range, and copy a methods and results paragraph.

Figures can be saved as PNG (high resolution) or SVG, and tables as CSV.

## Try it

Press **Open the example** on the first step. The example file (`examples/example-catchments.csv`) holds 60 **synthetic** catchments placed along the Western Ghats. It was generated with known relations so you can check that the calculator recovers them. Do not quote its numbers as real results.

## Files

| File | What it is |
|---|---|
| `index.html` | The calculator |
| `guide.html` | Plain-language guide: concepts, steps, scores, good practice, glossary, citation |
| `assets/app.js` | Calculator logic |
| `assets/common.js` | Shared helpers (file reading, statistics, charts, downloads) |
| `assets/style.css` | Look and layout |
| `examples/` | Example catchment table and example ungauged catchments |

## Publish on GitHub Pages

1. Create a public repository named `regionalisation-calculator` and upload these files (keep the folder structure).
2. In the repository, open **Settings → Pages**. Under "Build and deployment", choose **Deploy from a branch**, select `main` and `/ (root)`, and save.
3. After a minute the site is live at `https://<your-user-name>.github.io/regionalisation-calculator/`.

To run it locally, open `index.html` in a browser. The example still works, because a built-in copy is used when the file cannot be fetched. Reading Excel files needs an internet connection, because the Excel reader loads from a CDN; CSV files work offline.

## Methods in brief

- **Regression equations:** ordinary least squares. Power equations are fitted on log(y) and log(x), and exponential equations on log(y). Controls are chosen by best-subset search or forward stepwise selection using AIC or adjusted R², with a VIF limit and an optional p < 0.05 rule.
- **Genetic programming:** tree-based symbolic regression with tournament selection, subtree crossover and mutation, linear scaling (Keijzer, 2003) and a length penalty. The best equation of each length is kept.
- **Validation:** a random split into training and test sets, plus leave-one-out cross-validation for the regression equations (controls fixed).
- **Scores:** NSE, R², RMSE, MAE, PBIAS and KGE.

See `guide.html` for the full explanation and references.

## How to cite

> Madival, H. P. (2026). *Regionalisation Calculator: a browser tool for building and testing regional equations for ungauged catchments.* https://github.com/hpmadival/regionalisation-calculator

A `CITATION.cff` file is included, so GitHub shows a "Cite this repository" button.

## Licence

MIT © 2026 Harshit Prakash Madival
