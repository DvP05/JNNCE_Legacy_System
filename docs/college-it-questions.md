# Questions for the college IT team

Please answer these before we install (steps in [deploy/README.md](../deploy/README.md)). Where there is a default, we assumed it; tell us if it is wrong.

| Question | Why we need it | Default we assumed |
| --- | --- | --- |
| Which operating system and version will the server run? Is Docker Engine installed, with the Compose plugin (`docker compose version`)? | Everything runs as Docker containers. | Recent Ubuntu or Debian Linux, with Docker Engine and the Compose plugin installed by IT. |
| Which DNS name under `jnnce.ac.in` can we use, and who creates it? | Sign-in links, invites and the HTTPS certificate all use this name. | `legacy.jnnce.ac.in`, pointed at the server by IT. |
| Can inbound ports 80 and 443 reach the server from the internet? | Port 80 is needed to get and renew the free HTTPS certificate; 443 serves the site. | Both open. |
| Outbound SMTP: which host, port, login, and sender address? What are the sending limits? | The site emails sign-in links and claim invites. It refuses to start in production without this. | An authenticated SMTP account on port 587 with STARTTLS, sending as a college address such as `legacy@jnnce.ac.in`. Invites are paced at 20 a minute and 300 a day. |
| Will SPF and DKIM be set up for the sender domain, and can the server's SMTP be used for it? | Without them invites land in spam or are rejected. | IT publishes SPF/DKIM for the sender domain. |
| How much disk space can we use? | The database plus 14 days of nightly backups. | 20 GB free; the pilot data is a few hundred megabytes at most. |
| Where are backups copied off the server, and who checks them? | A backup on the same disk is lost with the disk. See [deploy/RESTORE.md](../deploy/RESTORE.md). | IT copies the backup folder to another machine or storage nightly. |
| Who has SSH and sudo on the server? | Someone must run updates, look at logs and restore backups. | Two named people from IT, plus one department contact. |
| What is the patching schedule for the OS and Docker? | Security updates, and knowing when the server reboots. | Monthly, with Docker containers restarting on their own after a reboot. |
| Is there an uptime expectation or a maintenance window? | We schedule updates and restores around it. | Best effort during the pilot; updates on weekday evenings. |
