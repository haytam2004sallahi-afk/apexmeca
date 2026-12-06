import translateHandler from '../../api/translate.js';

export async function handler(event) {
  const response = {
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
    statusCode: 200,
    body: null,
    setHeader(name, value) {
      this.headers[name] = value;
    },
    status(statusCode) {
      this.statusCode = statusCode;
      return this;
    },
    json(body) {
      this.body = body;
      return this;
    },
  };
  const request = {
    method: event.httpMethod,
    headers: event.headers,
    body: event.body,
  };

  await translateHandler(request, response);
  return {
    statusCode: response.statusCode,
    headers: response.headers,
    body: JSON.stringify(response.body),
  };
}
