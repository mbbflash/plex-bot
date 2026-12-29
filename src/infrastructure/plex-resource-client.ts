import type { PlexFailureReason } from '../domain/plex-availability';
import { isTimeoutError, PlexClientError } from './plex-client-error';
import { boundedText, OversizedBodyError } from './bounded-body';
import { globalFetch } from './global-fetch';

export interface PlexResourceConnection {
  uri?: string;
  protocol?: string;
  local?: string | number | boolean;
  relay?: string | number | boolean;
}

interface PlexResourceDevice {
  clientIdentifier?: string;
  provides?: string;
  Connection?: PlexResourceConnection | PlexResourceConnection[];
}

interface ResourcesDocument {
  MediaContainer?: { Device?: PlexResourceDevice | PlexResourceDevice[] };
}

type Fetch = typeof fetch;
const RESOURCES_URL = 'https://plex.tv/api/resources?includeHttps=1&includeRelay=1';
const MAX_RESOURCES_BYTES = 1024 * 1024;
const unsafeXml = /<!DOCTYPE|<!ENTITY/i;

/** Il parser serve solo per trovare il server: caricarlo dopo accorcia ogni avvio a freddo. */
const parseResources = async (xml: string): Promise<ResourcesDocument | undefined> => {
  const { XMLParser, XMLValidator } = await import('fast-xml-parser');
  if (XMLValidator.validate(xml) !== true) {
    return undefined;
  }
  return new XMLParser({
    ignoreAttributes: false,
    attributeNamePrefix: '',
    processEntities: false,
    allowBooleanAttributes: false,
  }).parse(xml) as ResourcesDocument;
};

const asArray = <Value>(value?: Value | Value[]): Value[] =>
  value === undefined ? [] : Array.isArray(value) ? value : [value];

const failureReason = (error: unknown): PlexFailureReason =>
  isTimeoutError(error) ? 'timeout' : 'network';

export interface PlexResourceSource {
  connections(
    machineId: string,
    signal?: AbortSignal,
    timeoutMs?: number
  ): Promise<PlexResourceConnection[]>;
}

export class PlexResourceClient implements PlexResourceSource {
  constructor(
    private readonly token: string,
    private readonly fetcher: Fetch = globalFetch,
    private readonly timeoutMs = 1_000
  ) {}

  async connections(
    machineId: string,
    signal?: AbortSignal,
    timeoutMs = this.timeoutMs
  ): Promise<PlexResourceConnection[]> {
    let response: Response;
    try {
      response = await this.fetcher(RESOURCES_URL, {
        method: 'GET',
        redirect: 'error',
        headers: { Accept: 'application/xml', 'X-Plex-Token': this.token },
        signal: signal
          ? AbortSignal.any([signal, AbortSignal.timeout(timeoutMs)])
          : AbortSignal.timeout(timeoutMs),
      });
    } catch (error) {
      throw new PlexClientError(failureReason(error));
    }
    if (!response.ok) {
      throw new PlexClientError('http');
    }
    let xml: string;
    try {
      xml = await boundedText(response, MAX_RESOURCES_BYTES);
    } catch (error) {
      throw new PlexClientError(
        error instanceof OversizedBodyError ? 'invalid-response' : failureReason(error)
      );
    }
    if (unsafeXml.test(xml)) {
      throw new PlexClientError('invalid-response');
    }
    let document: ResourcesDocument | undefined;
    try {
      document = await parseResources(xml);
    } catch {
      throw new PlexClientError('invalid-response');
    }
    if (!document) {
      throw new PlexClientError('invalid-response');
    }
    const devices = asArray(document.MediaContainer?.Device).filter(
      ({ clientIdentifier, provides }) =>
        clientIdentifier === machineId && provides?.split(',').includes('server')
    );
    if (devices.length !== 1) {
      throw new PlexClientError('invalid-response');
    }
    return asArray(devices[0].Connection);
  }
}
