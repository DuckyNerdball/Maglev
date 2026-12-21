# Debrid error messages

_Fix error messages when sending torrents through TorBox, AllDebrid, Real-Debrid, or Offcloud, including API keys, expired plans, and failed jobs._

Messages shown when a debrid service stops or refuses a torrent. Every stopped job can fall back to downloading directly. The messages use TorBox as the example service; yours shows its own name.

Related: [Debrid services](/maglev/docs/guides/debrid)

## Messages

### TorBox signed you out

Sign in again to keep going.

Code: DEBRID_SIGN_IN

### TorBox wants to confirm this sign-in

Open the email TorBox sent you, then try again.

Code: DEBRID_CONFIRM

### TorBox has closed this account

Disconnect it, or download it directly instead.

Code: DEBRID_ACCOUNT_CLOSED

### Your TorBox plan doesn't allow this

Download it directly instead.

Code: DEBRID_PLAN

### Your TorBox plan can't be used from apps

Download it directly, or switch to a paid TorBox plan.

Code: DEBRID_PLAN_NO_APPS

### Too big for your TorBox plan

This torrent is over your TorBox plan's size limit. Download it directly instead.

Code: DEBRID_TOO_LARGE

### Your TorBox account is full

All its active downloads are in use. Try again when one finishes.

Code: DEBRID_LIMIT

### You've used today's TorBox download allowance

Try again later, or download it directly.

Code: DEBRID_QUOTA

### TorBox isn't answering

Maglev will try again by itself.

Code: DEBRID_UNAVAILABLE

### TorBox couldn't fetch this torrent

It may have no one sharing it.

Code: DEBRID_FAILED

### TorBox refused this torrent

Download it directly instead.

Code: DEBRID_REFUSED

### TorBox doesn't allow this network

Turn off your VPN or try another network.

Code: DEBRID_NETWORK_REFUSED

### This torrent is no longer on TorBox

It was removed there.

Code: DEBRID_GONE

### This was sent with another TorBox account

Send it again with the account you use now.

Code: DEBRID_OTHER_ACCOUNT

### TorBox had a problem

Something went wrong. Try again, or download it directly.

Code: DEBRID_UNKNOWN
