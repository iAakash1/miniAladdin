/* Model ids are shown as their names: elastic_net as "Elastic net". */
import { strict as assert } from 'node:assert'
import test from 'node:test'

import { modelName } from '../src/lib/text'

const CASES: Array<[id: string, shown: string]> = [
  ['ridge', 'Ridge'],
  ['elastic_net', 'Elastic net'],
  ['sgd_huber', 'SGD Huber'],
  ['huber', 'Huber'],
  ['pca_ridge', 'PCA ridge'],
  ['pls', 'PLS'],
  ['hist_gradient_boosting', 'Histogram gradient boosting'],
  ['xgboost', 'XGBoost'],
  ['lightgbm', 'LightGBM'],
  ['catboost', 'CatBoost'],
  ['torch_mlp', 'Torch MLP'],
  ['ft_transformer', 'FT-Transformer'],
  ['lambdamart_date_query_v2', 'LambdaMART date query v2'],
  ['linear_oof_stacker', 'Linear out-of-fold stacker'],
  ['ols', 'OLS'],
  ['baseline_iv_premium', 'IV premium baseline'],
  ['baseline_zero', 'Zero baseline'],
  ['baseline_low_volatility', 'Low volatility baseline'],
  ['baseline_mom_252_21_xs', 'Cross-sectional momentum baseline (252/21 sessions)'],
  ['baseline_reversal_5_xs', 'Cross-sectional reversal baseline (5 sessions)'],
  ['baseline_vol_63_xs', 'Cross-sectional volatility baseline (63 sessions)'],
]

test('model ids read as model names', () => {
  for (const [id, shown] of CASES) assert.equal(modelName(id), shown, id)
})

test('engine sentences get a capital, identifiers do not', async () => {
  const { capitalised } = await import('../src/lib/text')
  assert.equal(capitalised('configured but not yet initialised'), 'Configured but not yet initialised')
  assert.equal(capitalised('gap of 26 sessions between every train_end'), 'Gap of 26 sessions between every train_end')
  assert.equal(capitalised('point_in_time'), 'point_in_time')
  assert.equal(capitalised('src/quant/pit/adjust.py'), 'src/quant/pit/adjust.py')
  assert.equal(capitalised('16 features declared'), '16 features declared')
  assert.equal(capitalised('Already capitalised'), 'Already capitalised')
})

test('prediction targets read as words, unknown ones stay as ids', async () => {
  const { targetName } = await import('../src/lib/text')
  assert.equal(targetName('fwd_rank_21'), '21-session forward rank')
  assert.equal(targetName('fwd_ret_5'), '5-session forward return')
  assert.equal(targetName('excess_ret'), 'excess_ret')
})
