import { describe, expect, it, vi } from 'vitest';
import { createPaystackClient } from '../../src/integrations/paystack.client.js';

describe('paystack.client', () => {
  it('initializes a transaction with NGN currency and returns checkout details', async () => {
    const fetchImpl = vi.fn(async () => ({
      ok: true,
      status: 200,
      json: async () => ({
        status: true,
        data: {
          authorization_url: 'https://checkout.paystack.com/abc',
          access_code: 'ACC_123',
          reference: 'PAY-1',
        },
      }),
    }));

    const client = createPaystackClient({
      secretKey: 'sk_test_123',
      baseUrl: 'https://api.paystack.co/',
      fetchImpl,
    });

    const result = await client.initializeTransaction({
      email: 'parent@example.com',
      amountKobo: 2_500_000n,
      reference: 'PAY-1',
    });

    expect(result).toEqual({
      authorizationUrl: 'https://checkout.paystack.com/abc',
      accessCode: 'ACC_123',
      reference: 'PAY-1',
    });
    expect(fetchImpl).toHaveBeenCalledWith(
      'https://api.paystack.co/transaction/initialize',
      expect.objectContaining({
        method: 'POST',
        headers: expect.objectContaining({ Authorization: 'Bearer sk_test_123' }),
      }),
    );
  });

  it('verifies a transaction and separates requested_amount, fees, and gross amount', async () => {
    const fetchImpl = vi.fn(async () => ({
      ok: true,
      status: 200,
      json: async () => ({
        status: true,
        data: {
          status: 'success',
          reference: 'PAY-1',
          currency: 'NGN',
          channel: 'card',
          requested_amount: 2_500_000,
          fees: 37_500,
          amount: 2_537_500,
          paid_at: '2026-12-26T00:00:00.000Z',
          gateway_response: 'Successful',
        },
      }),
    }));

    const client = createPaystackClient({ secretKey: 'sk_test_123', fetchImpl });
    const result = await client.verifyTransaction('PAY-1');

    expect(result.requestedAmountKobo).toBe(2_500_000n);
    expect(result.feeKobo).toBe(37_500n);
    expect(result.grossAmountKobo).toBe(2_537_500n);
    expect(result.channel).toBe('card');
  });

  it('maps Paystack API errors, invalid JSON, and network failures to 502 BadGatewayError', async () => {
    const apiErrClient = createPaystackClient({
      secretKey: 'sk_test_123',
      fetchImpl: vi.fn(async () => ({
        ok: false,
        status: 400,
        json: async () => ({ status: false, message: 'Transaction not found' }),
      })),
    });
    await expect(apiErrClient.verifyTransaction('BAD')).rejects.toMatchObject({
      statusCode: 502,
      code: 'PAYSTACK_ERROR',
    });

    const netErrClient = createPaystackClient({
      secretKey: 'sk_test_123',
      fetchImpl: vi.fn(async () => {
        throw new Error('ECONNRESET');
      }),
    });
    await expect(netErrClient.verifyTransaction('BAD')).rejects.toMatchObject({
      statusCode: 502,
      code: 'PAYSTACK_UNREACHABLE',
    });

    const badJsonClient = createPaystackClient({
      secretKey: 'sk_test_123',
      fetchImpl: vi.fn(async () => ({
        ok: true,
        status: 200,
        json: async () => {
          throw new SyntaxError('Unexpected token');
        },
      })),
    });
    await expect(badJsonClient.verifyTransaction('BAD')).rejects.toMatchObject({
      statusCode: 502,
      code: 'PAYSTACK_INVALID_RESPONSE',
    });
  });
});
