#!/bin/bash
# packs the half for the PC into direct-connection.tgz, which the server hands out
cd "$(dirname "$0")" && tar --transform 's#^pc#direct-connection#' --owner=0 --group=0 -czf direct-connection.tgz pc && tar tzf direct-connection.tgz
