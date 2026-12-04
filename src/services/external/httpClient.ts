const axios = require('axios');

interface HttpResult<T = any> {
  success: boolean;
  data?: T;
  error?: string;
  status?: number;
}

async function getJson<T = any>(url: string, options: any = {}): Promise<HttpResult<T>> {
  try {
    const response = await axios.get(url, { timeout: 10000, ...options });
    return { success: true, data: response.data as T, status: response.status };
  } catch (err: any) {
    return {
      success: false,
      error: (err as Error).message || 'Request failed',
      status: err.response?.status
    };
  }
}

async function getText(url: string, options: any = {}): Promise<HttpResult<string>> {
  try {
    const response = await axios.get(url, {
      timeout: 10000,
      responseType: 'text',
      ...options
    });
    return { success: true, data: String(response.data), status: response.status };
  } catch (err: any) {
    return {
      success: false,
      error: (err as Error).message || 'Request failed',
      status: err.response?.status
    };
  }
}

module.exports = { getJson, getText };

export {};
