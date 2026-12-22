async function setProfilePicture(sock, jid, buffer) {
  await sock.updateProfilePicture(jid, buffer);
}

module.exports = { setProfilePicture };
