import { UnauthorizedException } from '@nestjs/common';
import { UsersService } from '../users/users.service';
import { RealGoogleIdTokenStrategy } from './google-id-token.strategy';

describe('RealGoogleIdTokenStrategy', () => {
  const expiredTokenError = new Error('Token used too late, 1797068025.063 > 1794347134: {"iss":"https://accounts.google.com","email":"someone@example.com","name":"Some One"}');

  let strategy: RealGoogleIdTokenStrategy;
  let verifyIdToken: jest.Mock;
  let warnSpy: jest.SpyInstance;
  let errorSpy: jest.SpyInstance;

  beforeEach(() => {
    strategy = new RealGoogleIdTokenStrategy({} as UsersService, 'test-client-id');
    verifyIdToken = jest.fn();
    (strategy as unknown as { _oauthClient: { verifyIdToken: jest.Mock } })._oauthClient.verifyIdToken = verifyIdToken;
    warnSpy = jest.spyOn(strategy.logger, 'warn').mockImplementation(() => undefined);
    errorSpy = jest.spyOn(strategy.logger, 'error').mockImplementation(() => undefined);
  });

  describe('safeReason', () => {
    it('should strip the JSON payload appended by google-auth-library', () => {
      expect(RealGoogleIdTokenStrategy.safeReason(expiredTokenError)).toBe('Token used too late, 1797068025.063 > 1794347134');
    });

    it('should strip the token echoed back in the message', () => {
      expect(RealGoogleIdTokenStrategy.safeReason(new Error('Wrong number of segments in token: eyJhbGciOi.secret'))).toBe('Wrong number of segments in token');
      expect(RealGoogleIdTokenStrategy.safeReason(new Error("Can't parse token envelope: eyJhbGciOi'"))).toBe("Can't parse token envelope");
    });

    it('should keep messages without colon unchanged', () => {
      expect(RealGoogleIdTokenStrategy.safeReason(new Error('No pem found for envelope'))).toBe('No pem found for envelope');
    });

    it('should handle non-Error values', () => {
      expect(RealGoogleIdTokenStrategy.safeReason('plain failure')).toBe('plain failure');
    });
  });

  describe('validate', () => {
    it('should reject an expired token with a single warn line, without personal data', async () => {
      verifyIdToken.mockRejectedValue(expiredTokenError);

      await expect(strategy.validate({ query: { id_token: 'expired.token.sig' } })).rejects.toThrow(UnauthorizedException);

      expect(errorSpy).not.toHaveBeenCalled();
      expect(warnSpy).toHaveBeenCalledTimes(1);
      const logged = warnSpy.mock.calls[0][0] as string;
      expect(logged).toBe('Google ID token rejected: Token used too late, 1797068025.063 > 1794347134');
      expect(logged).not.toContain('someone@example.com');
      expect(logged).not.toContain('expired.token.sig');
    });

    it('should reject a request without id_token', async () => {
      await expect(strategy.validate({ query: {} })).rejects.toThrow(UnauthorizedException);

      expect(verifyIdToken).not.toHaveBeenCalled();
      expect(warnSpy).toHaveBeenCalledWith('Google ID token rejected: No id_token provided');
    });
  });
});
