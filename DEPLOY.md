# Deploy Device Monitor on the Oracle Cloud free tier

Run the entire Compose project on one Linux VM. Docker runs the React and Node.js app, PostgreSQL, Prometheus and Node Exporter together. This walkthrough uses an SSH tunnel so only the person with SSH access can reach the login page. No public web server or domain is required.

## 1. Get a free VM

1. [Create an Oracle Cloud account](https://signup.cloud.oracle.com/). Follow email, phone and payment-card verification. Read the [Free Tier FAQ](https://www.oracle.com/cloud/free/faq/) before signing up. Choose a home region carefully. Always Free compute capacity is tied to that region.
2. In the Oracle console open **Compute → Instances → Create instance**. Select an **Always Free eligible** Ubuntu 24.04 ARM image and **VM.Standard.A1.Flex** with **1 OCPU and 6 GB of RAM**. Keep the default boot disk if it fits your remaining storage allowance. Verify the estimate, networking and any existing resource usage before creating the VM. Avoid selecting paid add-ons or depending on trial credits.
3. Use a virtual cloud network with a public subnet, internet gateway and public IPv4 address for SSH. Restrict inbound TCP port 22 to your public IP address with a `/32` prefix. Check both subnet security lists and network security groups for broader rules. Leave 3000, 3001, 5432, 9090 and 9100 closed to the internet. Save the private SSH key locally. Never copy the private key into the project or onto the VM.
4. Wait for **Running** and copy the public IP. If capacity is unavailable, try another availability domain in your home region or retry later. Oracle can reclaim idle Always Free instances. Keep a separate backup of important data.

See [Oracle’s Always Free limits](https://docs.oracle.com/en-us/iaas/Content/FreeTier/freetier_topic-Always_Free_Resources.htm) and [instance creation guide](https://docs.oracle.com/en-us/iaas/Content/Compute/Tasks/launchinginstance.htm). The free allocation is account-wide. A VM is only free while your configuration and usage stay within the applicable allowances.

## 2. Transfer the ZIP

From PowerShell in the project folder, replace the address and key path with yours. Check the SSH host identity before accepting it. The Ubuntu image uses the SSH user `ubuntu`.

```powershell
$VmAddress = "YOUR_VM_PUBLIC_IP"
$KeyPath = "$HOME\.ssh\oracle.key"
scp -i $KeyPath .\device-monitor.zip "ubuntu@${VmAddress}:device-monitor.zip"
ssh -i $KeyPath "ubuntu@$VmAddress"
```

## 3. Install Docker and start the services on Ubuntu

Follow the [official Docker Engine setup for Ubuntu](https://docs.docker.com/engine/install/ubuntu/#install-using-the-apt-repository) for Docker Engine and the Compose plugin. On a fresh Ubuntu VM the repository installation is as follows.

```bash
sudo apt-get update
sudo apt-get install -y ca-certificates curl unzip
sudo install -m 0755 -d /etc/apt/keyrings
sudo curl -fsSL https://download.docker.com/linux/ubuntu/gpg -o /etc/apt/keyrings/docker.asc
sudo chmod a+r /etc/apt/keyrings/docker.asc
sudo tee /etc/apt/sources.list.d/docker.sources >/dev/null <<EOF
Types: deb
URIs: https://download.docker.com/linux/ubuntu
Suites: $(. /etc/os-release && echo "${UBUNTU_CODENAME:-$VERSION_CODENAME}")
Components: stable
Architectures: $(dpkg --print-architecture)
Signed-By: /etc/apt/keyrings/docker.asc
EOF
sudo apt-get update
sudo apt-get install -y docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
sudo docker compose version
mkdir -p ~/device-monitor
unzip ~/device-monitor.zip -d ~/device-monitor
cd ~/device-monitor
sudo docker run --rm -it -u "$(id -u):$(id -g)" -v "$PWD:/workspace" -w /workspace node:22-alpine node server/setup.js
chmod 600 .env
sudo docker compose up -d --build --wait
sudo docker compose ps
curl -fsS http://127.0.0.1:3000/api/health
```

Choose a new unique username and password in the setup prompt. Use a password manager. The archive omits all local credentials. This initializes an independent database with the original demo devices. The local machine’s database and graph history stay local. Keep the generated `.env` private and backed up alongside the database. After reboot, run `cd ~/device-monitor && sudo docker compose up -d --wait` if needed.

## 4. Open the deployment from your PC

In PowerShell with the same variables from step 2, start the tunnel. Keep it open while using the dashboard.

```powershell
ssh -i $KeyPath -N -o ExitOnForwardFailure=yes -L 127.0.0.1:3010:127.0.0.1:3000 -L 127.0.0.1:9091:127.0.0.1:9090 "ubuntu@$VmAddress"
```

Open [the VM dashboard](http://127.0.0.1:3010) and log in with the VM credentials. Use a separate browser profile if you are also signed into your local dashboard. Cookies on the same hostname can be shared across different ports. Closing the tunnel leaves the deployment running.

## 5. Prove the data comes from the VM

1. Open [Prometheus targets](http://127.0.0.1:9091/targets). Confirm `docker-linux` is **UP**.
2. In Device Monitor select **Import from Prometheus → Live targets → exporter:9100**. Enter a display name such as **Oracle VM**, select **Server** and choose **Import device**. Wait for at least two successful scrapes for CPU utilization.
3. Select **Graphs → 1 min**. In [Prometheus](http://127.0.0.1:9091/graph) run the queries below. Compare the same time window. The UI rounds values. On a standard Linux VM the CPU and memory collectors read the kernel’s `/proc` data visible to the exporter. Compare processor count and memory against `nproc` and `free -h` in the VM to confirm scope. The Windows Docker Desktop demo measures Docker’s Linux environment. GPU usage stays unavailable without a GPU exporter.

```promql
up{job="docker-linux"}
100 * (1 - avg(rate(node_cpu_seconds_total{job="docker-linux",mode="idle"}[10s])))
(node_memory_MemTotal_bytes{job="docker-linux"} - node_memory_MemAvailable_bytes{job="docker-linux"}) / 1073741824
```

4. For an outage demonstration on this VM, run `sudo docker compose stop exporter` in the project directory. Watch the live target change to **Signal late** after the first failed scrape and **Offline** after three consecutive failures. Run `sudo docker compose start exporter` to restore it. The next successful scrape returns it to **Online**. This only interrupts data collection. A failed scrape can have other causes, including network loss.
5. If the whole VM shuts down, its dashboard and Prometheus stop too. Use an independently running monitor for alerts about that VM itself.

## Private access and public deployment

The tunnel encrypts traffic between your PC and the VM. The local endpoints use HTTP on loopback. For a publicly reachable deployment, first configure HTTPS with a reverse proxy, turn on `SECURE_COOKIES=true` and recreate the app. Preserve streaming responses for `/api/live`, enforce rate limits at the proxy and expose only the protected dashboard over HTTPS. Never publish the internal metrics listener, database, exporter or unauthenticated Prometheus API. Review the [session security guidance](https://cheatsheetseries.owasp.org/cheatsheets/Session_Management_Cheat_Sheet.html) before making changes.

The local build and Docker integration were tested on Windows with Docker Desktop. All four base image manifests include Linux ARM64. No Oracle account, cloud resources or public endpoint were created in this project run.
