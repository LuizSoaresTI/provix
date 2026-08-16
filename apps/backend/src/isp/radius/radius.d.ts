declare module 'radius' {
  export function encode(args: {
    code: string;
    secret: string;
    identifier?: number;
    attributes?: Array<[string, string | number]> | Record<string, unknown>;
    add_message_authenticator?: boolean;
  }): Buffer;

  export function decode(args: {
    packet: Buffer;
    secret: string;
  }): {
    code: string;
    identifier: number;
    length: number;
    attributes: Record<string, unknown>;
  };

  export function verify_response(args: {
    response: Buffer;
    request: Buffer;
    secret: string;
  }): boolean;

  export function load_dictionary(file: string): void;
}
