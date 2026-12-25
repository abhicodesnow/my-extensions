#!/bin/bash
# Adds the "stay on top" helper to GNOME. Log out and back in afterwards.
set -e
id=pop-out-on-top@local
mkdir -p ~/.local/share/gnome-shell/extensions
cp -r "$(dirname "$(readlink -f "$0")")/$id" ~/.local/share/gnome-shell/extensions/
now=$(gsettings get org.gnome.shell enabled-extensions)
if [[ $now != *"'$id'"* ]]; then
  [[ $now == *"'"* ]] && now="${now%]}, '$id']" || now="['$id']"
  gsettings set org.gnome.shell enabled-extensions "$now"
fi
echo "Done. Log out and back in to start it. To remove it: gnome-extensions uninstall $id"
