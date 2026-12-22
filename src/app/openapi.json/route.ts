const currency = { name: 'currency', in: 'path', required: true, schema: { type: 'string' } };
const id = { name: 'id', in: 'path', required: true, schema: { type: 'integer' } };
const success = { '200': { description: 'Success' } };
const secured = { security: [{ alertOwner: [] }], responses: { ...success, '401': { description: 'Owner session required' } } };
const jsonBody = (schema: Record<string, unknown>) => ({
  required: true, content: { 'application/json': { schema } },
});
const currencyResponses = {
  ...success, '400': { description: 'Invalid currency code' }, '422': { description: 'Validation error' },
};

export function GET() {
  return Response.json({
    openapi: '3.1.0',
    info: { title: 'Swap Spot', version: '2.0.0' },
    components: {
      securitySchemes: {
        alertOwner: { type: 'apiKey', in: 'cookie', name: 'swap_spot_alert_owner' },
      },
    },
    paths: {
      '/api/rates/latest': { get: {
        summary: 'Latest exchange rates',
        description: 'Each quote includes a timing_recommendation of BUY, HOLD, WAIT, or null when insufficient history is available.',
        responses: success,
      } },
      '/api/rates/{currency}': { get: {
        summary: 'Daily reference rate history',
        parameters: [currency, { name: 'days', in: 'query', schema: { type: 'integer', minimum: 1, maximum: 365, default: 30 } }],
        responses: currencyResponses,
      } },
      '/api/rates/timing/{currency}': { get: { summary: 'Exchange timing recommendation', parameters: [currency], responses: currencyResponses } },
      '/api/rates/travel-timing/{currency}': { get: {
        summary: 'Travel exchange timing',
        parameters: [currency, { name: 'travel_date', in: 'query', required: true, schema: { type: 'string', format: 'date' } }],
        responses: currencyResponses,
      } },
      '/api/rates/forecast/{currency}': { get: { summary: 'Monte Carlo forecast', parameters: [currency], responses: currencyResponses } },
      '/api/rates/health/sources': { get: { summary: 'Source health', responses: success } },
      '/api/alerts': {
        get: { summary: 'List active browser alerts', ...secured },
        post: {
          summary: 'Create a browser alert',
          ...secured,
          requestBody: jsonBody({
            type: 'object', required: ['currency_code', 'condition', 'threshold'],
            properties: {
              currency_code: { type: 'string' }, condition: { enum: ['below', 'above', 'percent_change'] },
              threshold: { type: 'number', exclusiveMinimum: 0 },
            },
          }),
        },
      },
      '/api/alerts/{id}': { delete: {
        summary: 'Deactivate a browser alert', parameters: [id], ...secured,
        responses: { ...secured.responses, '404': { description: 'Alert not found' } },
      } },
      '/api/alerts/{id}/claim': { post: {
        summary: 'Check and claim a browser alert', parameters: [id], ...secured,
        requestBody: jsonBody({ type: 'object', properties: { currency_code: { type: 'string' }, observed_at: { type: 'string' } } }),
      } },
      '/api/alerts/session': {
        post: {
          summary: 'Start an owner session',
          requestBody: jsonBody({ type: 'object', required: ['token'], properties: { token: { type: 'string' } } }),
          responses: secured.responses,
        },
        delete: { summary: 'End the owner session', responses: success },
      },
    },
  });
}
