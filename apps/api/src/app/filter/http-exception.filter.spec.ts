import { ArgumentsHost, HttpException, HttpStatus, Logger, NotFoundException, UnauthorizedException } from '@nestjs/common';
import { Request } from 'express';
import { HttpExceptionFilter } from './http-exception.filter';

describe('HttpExceptionFilter', () => {
  const buildHost = (request: Partial<Request>, response: { status: jest.Mock; json: jest.Mock }): ArgumentsHost => {
    return {
      switchToHttp: () => ({
        getRequest: () => request,
        getResponse: () => response,
      }),
    } as unknown as ArgumentsHost;
  };

  it('should format HttpException with standardized payload', () => {
    const filter = new HttpExceptionFilter();
    const response = {
      status: jest.fn().mockReturnThis(),
      json: jest.fn(),
    };
    const request = {
      method: 'GET',
      url: '/book/12',
      authInfo: undefined,
    };
    const exception = new HttpException(
      {
        message: 'Book with ID 12 not found',
        errorCode: 'RESOURCE_NOT_FOUND',
      },
      HttpStatus.NOT_FOUND
    );

    filter.catch(exception, buildHost(request as never, response));

    expect(response.status).toHaveBeenCalledWith(HttpStatus.NOT_FOUND);
    expect(response.json).toHaveBeenCalledWith(
      expect.objectContaining({
        statusCode: HttpStatus.NOT_FOUND,
        name: 'HttpException',
        message: 'Book with ID 12 not found',
        errorCode: 'RESOURCE_NOT_FOUND',
        path: '/book/12',
      })
    );
  });

  it('should format unknown errors as internal server error', () => {
    const filter = new HttpExceptionFilter();
    const response = {
      status: jest.fn().mockReturnThis(),
      json: jest.fn(),
    };
    const request = {
      method: 'GET',
      url: '/book',
      authInfo: undefined,
    };

    filter.catch(new Error('boom'), buildHost(request as never, response));

    expect(response.status).toHaveBeenCalledWith(HttpStatus.INTERNAL_SERVER_ERROR);
    expect(response.json).toHaveBeenCalledWith(
      expect.objectContaining({
        statusCode: HttpStatus.INTERNAL_SERVER_ERROR,
        name: 'Error',
        message: 'Internal server error',
        path: '/book',
      })
    );
  });
});

describe('HttpExceptionFilter logging', () => {
  const buildHost = (url: string) => {
    const response = { status: jest.fn().mockReturnThis(), json: jest.fn() };
    const host = {
      switchToHttp: () => ({
        getRequest: () => ({ method: 'GET', url }),
        getResponse: () => response,
      }),
    } as unknown as ArgumentsHost;
    return { host, response };
  };

  let filter: HttpExceptionFilter;
  let errorSpy: jest.SpyInstance;
  let warnSpy: jest.SpyInstance;
  let debugSpy: jest.SpyInstance;

  beforeEach(() => {
    filter = new HttpExceptionFilter();
    const logger = (filter as unknown as { logger: Logger }).logger;
    errorSpy = jest.spyOn(logger, 'error').mockImplementation(() => undefined);
    warnSpy = jest.spyOn(logger, 'warn').mockImplementation(() => undefined);
    debugSpy = jest.spyOn(logger, 'debug').mockImplementation(() => undefined);
  });

  it('should log 404 (bot probes) at debug level, without stack trace', () => {
    const { host } = buildHost('/api/.env.production');

    filter.catch(new NotFoundException('Cannot GET /api/.env.production'), host);

    expect(debugSpy).toHaveBeenCalledTimes(1);
    expect(debugSpy.mock.calls[0]).toHaveLength(1);
    expect(warnSpy).not.toHaveBeenCalled();
    expect(errorSpy).not.toHaveBeenCalled();
  });

  it('should log other 4xx as a single warn line, without stack trace', () => {
    const { host } = buildHost('/api/user');

    filter.catch(new UnauthorizedException('unauthorized'), host);

    expect(warnSpy).toHaveBeenCalledTimes(1);
    expect(warnSpy.mock.calls[0]).toHaveLength(1);
    expect(JSON.parse(warnSpy.mock.calls[0][0])).toEqual(
      expect.objectContaining({ method: 'GET', statusCode: 401, message: 'unauthorized', path: '/api/user' })
    );
    expect(errorSpy).not.toHaveBeenCalled();
  });

  it('should log 5xx as error with the stack trace', () => {
    const { host } = buildHost('/api/book');
    const error = new Error('boom');

    filter.catch(error, host);

    expect(errorSpy).toHaveBeenCalledWith(expect.any(String), error.stack);
  });

  it('should redact tokens from the logged path and message but not from the response', () => {
    const url = '/api/authent/google-id-token?id_token=eyJhbGciOi.secret.sig&foo=bar';
    const { host, response } = buildHost(url);

    filter.catch(new NotFoundException(`Cannot GET ${url}`), host);

    const logged = debugSpy.mock.calls[0][0] as string;
    expect(logged).not.toContain('eyJhbGciOi');
    expect(JSON.parse(logged)).toEqual(
      expect.objectContaining({
        path: '/api/authent/google-id-token?id_token=[REDACTED]&foo=bar',
        message: 'Cannot GET /api/authent/google-id-token?id_token=[REDACTED]&foo=bar',
      })
    );
    expect(response.json).toHaveBeenCalledWith(expect.objectContaining({ path: url }));
  });

  describe('redactUrl', () => {
    it.each([
      ['/a?access_token=abc', '/a?access_token=[REDACTED]'],
      ['/a?x=1&refresh_token=abc#frag', '/a?x=1&refresh_token=[REDACTED]#frag'],
      ['/a?token=abc&code=123&password=pwd', '/a?token=[REDACTED]&code=[REDACTED]&password=[REDACTED]'],
      ['/a?ID_TOKEN=abc', '/a?ID_TOKEN=[REDACTED]'],
      ['/a?book=12&tokenize=no', '/a?book=12&tokenize=no'],
      ['/api/book/12', '/api/book/12'],
    ])('should redact %s', (input, expected) => {
      expect(HttpExceptionFilter.redactUrl(input)).toBe(expected);
    });

    it('should return empty values unchanged', () => {
      expect(HttpExceptionFilter.redactUrl(undefined)).toBeUndefined();
      expect(HttpExceptionFilter.redactUrl('')).toBe('');
    });
  });
});
