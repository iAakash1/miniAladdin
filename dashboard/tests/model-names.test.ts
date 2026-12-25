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
]

test('model ids read as model names', () => {
  for (const [id, shown] of CASES) assert.equal(modelName(id), shown, id)
})
