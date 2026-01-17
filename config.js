// file name: config.js
require('dotenv').config();

module.exports = {
  server: {
    env: process.env.NODE_ENV,
    port: parseInt(process.env.PORT) || 3000,
    host: process.env.HOST || '0.0.0.0'
  },
  database: {
    uri: process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/windtalk_chat',
    options: { useNewUrlParser: true, useUnifiedTopology: true }
  },
  security: {
    jwtSecret: process.env.JWT_SECRET || 'windtalk-chat-secret',
    jwtExpiry: '24h',
    bcryptRounds: 10,
    allowedInviteCodes: [
      // 1 的 SHA256
      '6b86b273ff34fce19d6b804eff5a3f5747ada4eaa22f1d49c01e52ddb7875b4b',
      // 2 的 SHA256
      'd4735e3a265e16eee03f59718b9b5d03019c07d8b6c51f90da3a666eec13ab35',
      // 3 的 SHA256
      '4e07408562bedb8b60ce05c1decfe3ad16b72230967de01f640b7e4729b49fce',
      // 4 的 SHA256
      '4b227777d4dd1fc61c6f884f48641d02b4d121d3fd328cb08b5531fcacdabf8a',
      // 5 的 SHA256
      'ef2d127de37b942baad06145e54b0c619a1f22327b2ebbcfbec78f5564afe39d',
      // 6 的 SHA256
      'e7f6c011776e8db7cd330b54174fd76f7d0216b612387a5ffcfb81e6f0919683',
      // 7 的 SHA256
      '7902699be42c8a8e46fbbb4501726517e86b22c56a189f7625a6da49081b2451',
      // 8 的 SHA256
      '2c624232cdd221771294dfbb310aca000a0df6ac8b66b696d90ef06fdefb64a3',
      // 9 的 SHA256
      '19581e27de7ced00ff1ce50b2047e7a567c76b1cbaebabe5ef03f7c3017bb5b7',
      // 10 的 SHA256
      '4a44dc15364204a80fe80e9039455cc1608281820fe2b24f1e5233ade6af1dd5',
      // 11 的 SHA256
      '4fc82b26aecb47d2868c4efbe3581732a3e7cbcc6c2efb32062c08170a05eeb8',
      // 12 的 SHA256
      '6b51d431df5d7f141cbececcf79edf3dd861c3b4069f0b11661a3eefacbba918',
      // 13 的 SHA256
      '3fdba35f04dc8c462986c992bcf875546257113072a909c162f7e470e581e278',
      // 14 的 SHA256
      '8527a891e224136950ff32ca212b45bc93f69fbb801c3b1ebedac52775f99e61',
      // 15 的 SHA256
      'e629fa6598d732768f7c726b4b621285f9c3b85303900aa912017db7617d8bdb',
      // 16 的 SHA256
      'b17ef6d19c7a5b1ee83b907c595526dcb1eb06db8227d650d5dda0a9f4ce8cd9',
      // 17 的 SHA256
      '4523540f1504cd17100c4835e85b7eefd49911580f8efff0599a8f283be6b9e3',
      // 18 的 SHA256
      '4ec9599fc203d176a301536c2e091a19bc852759b255bd6818810a42c5fed14a',
      // 19 的 SHA256
      '9400f1b21cb527d7fa3d3eabba93557a18ebe7a2ca4e471cfe5e4c5b4ca7f767',
      // 20 的 SHA256
      'f5ca38f748a1d6eaf726b8a42fb575c3c71f1864a8143301782de13da2d9202b',
      // 21 的 SHA256
      '6f4b6612125fb3a0daecd2799dfd6c9c299424fd920f9b308110a2c1fbd8f443',
      // 22 的 SHA256
      '785f3ec7eb32f30b90cd0fcf3657d388b5ff4297f2f9716ff66e9b69c05ddd09',
      // 23 的 SHA256
      '535fa30d7e25dd8a49f1536779734ec8286108d115da5045d77f3b4185d8f790',
      // 24 的 SHA256
      'c2356069e9d1e79ca924378153cfbbfb4d4416b1f99d41a2940bfdb66c5319db',
      // 25 的 SHA256
      'b7a56873cd771f2c446d369b649430b65a756ba278ff97ec81bb6f55b2e73569',
      // 26 的 SHA256
      '5f9c4ab08cac7457e9111a30e4664920607ea2c115a1433d7be98e97e64244ca',
      // 27 的 SHA256
      '670671cd97404156226e507973f2ab8330d3022ca96e0c93bdbdb320c41adcaf',
      // 28 的 SHA256
      '59e19706d51d39f66711c2653cd7eb1291c94d9b55eb14bda74ce4dc636d015a',
      // 29 的 SHA256
      '35135aaa6cc23891b40cb3f378c53a17a1127210ce60e125ccf03efcfdaec458',
      // 30 的 SHA256
      '624b60c58c9d8bfb6ff1886c2fd605d2adeb6ea4da576068201b6c6958ce93f4',
      // 31 的 SHA256
      'eb1e33e8a81b697b75855af6bfcdbcbf7cbbde9f94962ceaec1ed8af21f5a50f',
      // 32 的 SHA256
      'e29c9c180c6279b0b02abd6a1801c7c04082cf486ec027aa13515e4f3884bb6b',
      // 33 的 SHA256
      'c6f3ac57944a531490cd39902d0f777715fd005efac9a30622d5f5205e7f6894',
      // 34 的 SHA256
      '86e50149658661312a9e0b35558d84f6c6d3da797f552a9657fe0558ca40cdef',
      // 35 的 SHA256
      '9f14025af0065b30e47e23ebb3b491d39ae8ed17d33739e5ff3827ffb3634953',
      // 36 的 SHA256
      '76a50887d8f1c2e9301755428990ad81479ee21c25b43215cf524541e0503269',
      // 37 的 SHA256
      '7a61b53701befdae0eeeffaecc73f14e20b537bb0f8b91ad7c2936dc63562b25',
      // 38 的 SHA256
      'aea92132c4cbeb263e6ac2bf6c183b5d81737f179f21efdc5863739672f0f470',
      // 39 的 SHA256
      '0b918943df0962bc7a1824c0555a389347b4febdc7cf9d1254406d80ce44e3f9',
      // 40 的 SHA256
      'd59eced1ded07f84c145592f65bdf854358e009c5cd705f5215bf18697fed103',
      // 41 的 SHA256
      '3d914f9348c9cc0ff8a79716700b9fcd4d2f3e711608004eb8f138bcba7f14d9',
      // 42 的 SHA256
      '73475cb40a568e8da8a045ced110137e159f890ac4da883b6b17dc651b3a8049',
    ]
  },
  app: {
    defaultRoom: 'windtalk_public_chat',
    maxMessageLength: 500
  }
};