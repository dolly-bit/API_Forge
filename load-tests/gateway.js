import http from 'k6/http';
import { check, sleep } from 'k6';
import { Rate, Trend } from 'k6/metrics';

const gatewayErrors = new Rate('gateway_errors');
const gatewayLatency = new Trend('gateway_latency', true);

const baseUrl = (__ENV.BASE_URL || '').replace(/\/$/, '');
const apiKey = __ENV.API_KEY || '';
const routeKey = __ENV.ROUTE_KEY || '';

export const options = {
  stages: [
    { duration: '30s', target: 5 },
    { duration: '60s', target: 20 },
    { duration: '30s', target: 0 },
  ],
  thresholds: {
    http_req_failed: ['rate<0.01'],
    http_req_duration: ['p(95)<1000'],
    checks: ['rate>0.99'],
    gateway_errors: ['rate<0.01'],
    gateway_latency: ['p(95)<1000'],
  },
};

export function setup() {
  if (!baseUrl || !apiKey || !routeKey) {
    throw new Error('Set BASE_URL, API_KEY, and ROUTE_KEY before running the test.');
  }
  return { url: `${baseUrl}/gateway/${encodeURIComponent(routeKey)}` };
}

export default function (data) {
  const response = http.get(data.url, {
    headers: {
      'X-API-Key': apiKey,
      'Accept': 'application/json',
    },
    tags: { name: 'gateway_request' },
    timeout: '15s',
  });

  const ok = check(response, {
    'gateway returns a non-5xx response': (r) => r.status > 0 && r.status < 500,
    'gateway response includes quota headers': (r) =>
      r.headers['X-Quota-Limit'] !== undefined,
  });

  gatewayErrors.add(!ok || response.status >= 500);
  gatewayLatency.add(response.timings.duration);
  sleep(0.2);
}
