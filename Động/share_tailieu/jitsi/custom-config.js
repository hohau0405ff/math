
// EduShare: nối vào cuối config.js do container jitsi/web sinh ra.
// BOSH theo đúng host/cổng người dùng đang mở (localhost, IP LAN, domain) để chạy được cả HTTP.
config.bosh = window.location.protocol + '//' + window.location.host + '/http-bind';
delete config.websocket;
config.prejoinConfig = { enabled: false };
config.prejoinPageEnabled = false;
config.disableDeepLinking = true;
config.requireDisplayName = false;
config.enableWelcomePage = false;
config.enableClosePage = false;
config.startWithAudioMuted = false;
config.disableInviteFunctions = true;
config.enableLobbyChat = false;
config.p2p = Object.assign({}, config.p2p, { enabled: true });
config.defaultLanguage = 'vi';
config.toolbarButtons = [
    'microphone', 'camera', 'desktop', 'chat', 'raisehand', 'tileview',
    'participants-pane', 'fullscreen', 'settings', 'hangup'
];
