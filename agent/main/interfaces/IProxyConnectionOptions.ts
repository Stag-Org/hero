export default interface IProxyConnectionOptions {
  // null: use the pool's shared MITM proxy (the session is matched by its password)
  address: string | null;
  username?: string;
  password?: string;
}
